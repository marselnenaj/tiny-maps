// The relay knows the regions, the map knows which part of one is in view.
// A pan, a tap and a zoom never send coordinates to a road authority.
const icon = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">' +
  '<g stroke="#0A121E" stroke-width="2.4" stroke-linejoin="round"><path fill="#FF982D" d="M7 25 13.5 4Q16 2 18.5 4L25 25Z"/>' +
  '<path fill="#FFB23E" d="M5 23H27L30 28H2Z"/></g><path fill="#FFF6DB" d="M13.3 9H18.7L20 13H12ZM11 16H21L22.5 21H9.5Z"/></svg>');
const active = (r, now) => (!r.start || r.start <= now) && (!r.end || now < r.end);
const key = at => at.join(",");
const inside = (b, [w, s, e, n]) => b.getEast() >= w && b.getWest() <= e && b.getNorth() >= s && b.getSouth() <= n;

export async function setup({ map, enabled, liveJson, close, selected }) {
  const img = new Image(64, 64);
  img.src = icon;
  await img.decode();
  if (!map.hasImage("cat-roadworks")) map.addImage("cat-roadworks", img, { pixelRatio: 2 });
  map.addSource("roadworks", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({ id: "roadworks", source: "roadworks", type: "symbol", minzoom: 12,
    layout: { "icon-image": "cat-roadworks", "icon-padding": 2, "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.62, 16, 0.88] } },
  map.getLayer("pois-hover") ? "pois-hover" : undefined);

  const places = new Map(), pending = new Map(), cache = new Map();
  let index, next = 0, timer;
  function refresh() {
    clearTimeout(timer);
    const now = Date.now(), bounds = map.getBounds(), on = enabled();
    const card = selected();
    if (on && !index && now >= next) {
      next = now + 60000;
      liveJson("roadworks", 3600000).then(list => {
        if (Array.isArray(list)) { index = list; refresh(); }
      });
    }
    const want = on && index ? index.filter(f => inside(bounds, f.box)) : [];
    for (const id of cache.keys()) if (!want.some(f => f.id === id)) cache.delete(id);
    const points = new Map();
    let wait = index ? 3600000 : 60000;
    for (const feed of want) {
      const { id } = feed, hit = cache.get(id);
      if ((!hit || hit.until <= now) && !pending.has(id) && pending.size < 3) {
        pending.set(id, liveJson("roadworks?region=" + encodeURIComponent(id), 0).then(data => {
          pending.delete(id);
          const items = Array.isArray(data?.items) ? data.items : [];
          const until = data?.expires ? Math.max(Date.now() + 1000, Math.min(data.expires, Date.now() + 3600000)) : Date.now() + 30000;
          cache.set(id, { items, updated: data?.updated, until });
          refresh();
        }));
      }
      if (!hit) continue;
      if (hit.until > now) wait = Math.min(wait, hit.until - now);
      for (const item of hit.items) {
        if (!active(item, now) || !bounds.contains(item.at)) continue;
        const k = key(item.at);
        if (!points.has(k)) points.set(k, []);
        points.get(k).push({ ...item, feed, updated: hit.updated });
        if (item.end) wait = Math.min(wait, item.end - now);
      }
    }
    if (card) for (const item of card) {
      const hit = cache.get(item.feed.id);
      if (!active(item, now) || (hit && hit.updated !== item.updated && !hit.items.some(r =>
        key(r.at) === key(item.at) && r.road === item.road && r.detail === item.detail && r.start === item.start && r.end === item.end))) {
        close();
        break;
      }
      if (item.end) wait = Math.min(wait, item.end - now);
    }
    if (places.size || points.size) {
      const features = [];
      places.clear();
      for (const [k, rows] of points) {
        places.set(k, rows);
        features.push({ type: "Feature", properties: { k }, geometry: { type: "Point", coordinates: rows[0].at } });
      }
      map.getSource("roadworks").setData({ type: "FeatureCollection", features });
    }
    if ((on || card) && !document.hidden) timer = setTimeout(refresh, Math.max(100, wait));
  }

  function hit(p, finger) {
    if (!places.size || !enabled()) return;
    const box = finger ? [[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]] : p;
    const f = map.queryRenderedFeatures(box, { layers: ["roadworks"] })[0];
    return f && places.get(f.properties.k);
  }
  const sources = () => [...new Set([...places.values()].flat().map(r => r.feed))];
  return { refresh, hit, sources, at: pos => places.get(key(pos)) };
}

const unit = (locale, value, name) => new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "long", maximumFractionDigits: 1 }).format(value);
export function period({ start, end, feed }, locale, tr) {
  const fmt = opts => new Intl.DateTimeFormat(locale, { timeZone: feed.zone, ...opts });
  const date = fmt({ day: "numeric", month: "short", year: "numeric" });
  const clock = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const local = new Intl.DateTimeFormat("en-GB", { timeZone: feed.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const midnight = t => t != null && local.format(t) === "00:00";
  const days = midnight(start) && midnight(end);
  const stamp = t => date.format(t) + (days ? "" : " · " + clock.format(t));
  let duration = "";
  if (start && end) {
    const hours = (end - start) / 3600000;
    duration = hours >= 365 * 24 ? "≈ " + unit(locale, hours / (365.25 * 24), "year")
      : days ? unit(locale, Math.round(hours / 24), "day")
      : hours >= 48 ? unit(locale, hours / 24, "day")
      : hours >= 1 ? unit(locale, hours, "hour") : unit(locale, Math.ceil(hours * 60), "minute");
  }
  return { duration, from: start ? stamp(start) : tr("Beginn offen"), to: end ? stamp(days ? end - 1 : end) : tr("Ende offen") };
}

export function showCard(rows, { $, tr, locale }) {
  const first = rows[0], title = first.road && first.road.length <= 48 ? first.road : tr("Baustelle");
  $("cardIcon").src = icon;
  $("cardName").textContent = title;
  $("cardKind").hidden = false;
  $("cardKind").textContent = [title === first.road ? tr("Baustelle") : first.feed.name, rows.length === 1 && period(first, locale, tr).duration].filter(Boolean).join(" · ");
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || "" });
  const link = (href, text) => /^https:\/\//.test(href || "") ? Object.assign(el("a", "", text), { href, target: "_blank", rel: "noopener noreferrer" }) : el("span", "", text);
  const body = el("div", "roadworks");
  for (const item of rows) {
    const { feed, road, detail, updated } = item, { from, to } = period(item, locale, tr);
    const part = el("div", "work");
    if (item !== first || (road && title !== road)) part.append(el("strong", "card-row", road || tr("Baustelle")));
    const span = el("div", "work-time");
    if (!item.start && !item.end) span.textContent = tr("Kein Zeitraum angegeben");
    else span.append(el("span", "", from), el("span", "work-arrow", "→"), el("span", "", to));
    part.append(span);
    if (detail && detail !== road) part.append(el("p", "card-row", detail));
    const time = new Intl.DateTimeFormat(locale, { timeZone: feed.zone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
    const credit = el("p", "work-source");
    credit.append(link(feed.href, feed.credit || feed.name), " · ", link(feed.licenseUrl, feed.license));
    part.append(credit);
    if (Number.isFinite(updated)) part.append(el("p", "work-source", tr("Bearbeitet · abgerufen {time}", { time: time.format(updated) })));
    body.append(part);
  }
  $("card").querySelector(".card-body").prepend(body);
  return title;
}
