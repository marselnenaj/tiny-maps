// Natural hazards (docs/hazards.md). The bounds are only a way to save requests
// while looking at another continent. The list always asks for every feed.
const northAmerica = [[-180, 15, -45, 85], [165, 45, 180, 75]];
const norway = [[-10, 55, 40, 82]], hongKong = [[113.8, 22.1, 114.5, 22.6]];
const feeds = [
  { id: "earthquake", name: "Erdbeben", scope: "USGS · Letzte 24 Stunden" },
  { id: "tsunami", name: "Tsunamis", scope: "NTWC · US-Festland, Alaska und Kanada", boxes: northAmerica },
  { id: "tsunami-ptwc", name: "Tsunamis", scope: "PTWC · Hawaii, US-Pazifikinseln, Puerto Rico und Amerikanische Jungferninseln", boxes: [[-162, 17, -154, 24], [143, 12, 147, 22], [-172, -16, -167, -10], [-69, 16, -63, 20]] },
  { id: "tsunami-hk", name: "Tsunamis", scope: "HKO · Hongkong, gebietsweit", boxes: hongKong },
  { id: "volcano", name: "Vulkane", scope: "USGS · USA und Außengebiete", boxes: [...northAmerica, [135, -20, 180, 40], [-180, -20, -160, 15]] },
  { id: "volcano-jp", name: "Vulkane", scope: "JMA · Japan", boxes: [[122, 22, 150, 47]] },
  { id: "volcano-nz", name: "Vulkane", scope: "GeoNet · Neuseeland", boxes: [[165, -49, 180, -28], [-180, -33, -175, -28]] },
  { id: "volcano-is", name: "Vulkane", scope: "IMO · Island, Luftfahrt", boxes: [[-26, 62, -12, 68]] },
  { id: "volcano-eonet", name: "Vulkane", scope: "NASA EONET · Dokumentierte Aktivität, letzte 30 Tage" },
  { id: "ash", name: "Vulkanasche", scope: "AWC · Beobachtete Aschewolken, Luftfahrt" },
  { id: "landslide", name: "Erdrutsche", scope: "USGS · Seismisch erfasst, letzte 30 Tage" },
  { id: "landslide-no", name: "Erdrutsche", scope: "NVE · Warngebiete in Norwegen", boxes: norway },
  { id: "landslide-nve", name: "Erdrutsche", scope: "NVE · Erdrutsche und Felsstürze in Norwegen, letzte 90 Tage", boxes: norway },
  { id: "landslide-hk", name: "Erdrutsche", scope: "HKO · Hongkong, gebietsweit", boxes: hongKong },
  { id: "avalanche", name: "Lawinen", scope: "NWS · Warngebiete in den USA", boxes: northAmerica },
  { id: "avalanche-alps", name: "Lawinen", scope: "ALBINA · Tirol, Kärnten, Südtirol und Trentino", boxes: [[9, 45, 16, 49]] },
  { id: "avalanche-by", name: "Lawinen", scope: "Lawinenwarndienst Bayern", boxes: [[9, 47, 14, 49]] },
  { id: "avalanche-ch", name: "Lawinen", scope: "SLF · Schweiz", boxes: [[5, 45, 11, 48]] },
  { id: "avalanche-no", name: "Lawinen", scope: "NVE · Norwegen und Spitzbergen, Kurzfassung", boxes: norway },
];
const paths = {
  earthquake: "M5 16h6l3-9 4 18 3-9h6",
  tsunami: "M6 20c4-8 7-13 13-13 4 0 7 3 7 7-2-2-6-2-7 1-1 3 2 6 6 5M6 24q3 2 6 0t6 0 7 0",
  volcano: "M5 24l8-10h6l8 10ZM16 9V5M10 10 8 8M22 10l2-2M11 18l4 1 2-2 4 2",
  ash: "M10 18a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 1 1 1 7ZM10 22h1m4 3h1m4-3h1",
  landslide: "M6 7v7l10 11h10M14 8l5-1 2 5-5 2ZM22 17l3-1 1 3-3 1Z",
  avalanche: "M5 23 14 7l5 8M10 15l4 2 3-3M17 23h7a3 3 0 0 0 0-6 4 4 0 0 0-7 2 2 2 0 0 0 0 4Z",
};
const colour = ["", "#F2C230", "#F28A1E", "#FF6357"];
const danger = ["", "#75D489", "#F2D042", "#FF972B", "#FF5246", "#BD173D"];
const paint = (f, row) => row?.danger ? danger[row.danger] : f.id === "ash" ? "#AFC5FF" : colour[row?.level || 1];
const type = feed => feed.id.split("-")[0];
const active = (row, t) => row.start <= t && t < row.end;
const key = (feed, row) => feed.id + "/" + row.id;
function minZoom(row) {
  // One sign per shared forecast from far out. The individual areas
  // stay tappable at every overview zoom, even without their own sign.
  if (row.danger && row.group && row.group !== row.id) return 8;
  return row.magnitude == null || row.magnitude >= 4.5 ? 0 : row.magnitude >= 2.5 ? 4 : 7;
}
let C, timer, selection, expanded, dates, days, numbers, enabled, nextRequest = 0;
const pins = new Map();

function inView(feed) {
  if (!feed.boxes) return true;
  const b = C.map.getBounds();
  return feed.boxes.some(([w, s, e, n]) => {
    const shift = Math.ceil((b.getWest() - e) / 360) * 360;
    return b.getEast() >= w + shift && b.getNorth() >= s && b.getSouth() <= n;
  });
}

// Draw each sign once for the map and its key. A dark rim against snow,
// a light edge against water. An observation keeps the same colour at every magnitude.
function sign(kind, fillColour) {
  const name = "hz-" + kind + fillColour.slice(1);
  if (C.map.hasImage(name)) return name;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.lineJoin = ctx.lineCap = "round";
  for (const [radius, fill] of [[15.8, "#FFF"], [14.9, "#0A121E"], [12.9, fillColour]]) {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(16, 16, radius, 0, 2 * Math.PI); ctx.fill();
  }
  ctx.strokeStyle = fillColour === danger[5] ? "#FFF" : "#0A121E";
  ctx.lineWidth = kind === "earthquake" ? 2.6 : 2;
  ctx.stroke(new Path2D(paths[kind]));
  C.map.addImage(name, ctx.getImageData(0, 0, 64, 64), { pixelRatio: 2 });
  return name;
}

function layers() {
  const map = C.map;
  if (map.getSource("hazards")) return;
  const before = map.getStyle().layers.find(l => l.type === "symbol" || l.type === "fill-extrusion")?.id;
  map.addSource("hazards", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const area = { source: "hazards", filter: ["==", ["geometry-type"], "Polygon"] };
  map.addLayer({ id: "hazard-fill", type: "fill", ...area,
    paint: { "fill-color": ["get", "colour"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, .2, 13, .06] } }, before);
  map.addLayer({ id: "hazard-line", type: "line", ...area,
    paint: { "line-color": ["get", "colour"], "line-width": ["interpolate", ["linear"], ["zoom"], 4, .75, 9, 1.8], "line-opacity": .85 } }, before);
  map.addLayer({ id: "hazards", type: "symbol", source: "hazards",
    filter: ["all", ["==", ["geometry-type"], "Point"], [">=", ["zoom"], ["get", "z"]]],
    layout: { "icon-image": ["get", "icon"], "icon-padding": 2, "symbol-sort-key": ["get", "rank"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 1, .7, 7, .85, 13, 1],
      "icon-pitch-alignment": "viewport", "icon-rotation-alignment": "viewport" } });
}

function draw() {
  pins.clear();
  const features = [];
  // EONET, USGS and IMO use the same Smithsonian number. The national
  // status wins the pin. The dated catalogue entry stays in the list.
  const current = new Set();
  for (const f of feeds) if (f.id === "volcano" || f.id === "volcano-is") {
    for (const row of f.rows || []) current.add(row.id);
  }
  if (C.on()) for (const f of feeds) for (const row of f.rows || []) {
    if (f.id === "volcano-eonet" && current.has(row.id)) continue;
    const k = key(f, row);
    pins.set(k, { f, row });
    const fill = paint(f, row);
    if (row.geometry) features.push({ type: "Feature", geometry: row.geometry, properties: { k, colour: fill } });
    if (row.at) features.push({ type: "Feature", geometry: { type: "Point", coordinates: row.at }, properties: {
      k, icon: sign(type(f), fill), z: minZoom(row),
      rank: row.status === "event" ? 20 - (row.magnitude || 0) : row.danger ? 5 - row.danger : 3 - row.level,
    } });
  }
  if (!features.length && !C.map.getSource("hazards")) return;
  layers();
  C.map.getSource("hazards").setData({ type: "FeatureCollection", features });
}

function find(layer, p, pad) {
  if (!pins.size || !C.map.getLayer(layer)) return;
  const box = pad ? [[p.x - pad, p.y - pad], [p.x + pad, p.y + pad]] : p;
  const [feature] = C.map.queryRenderedFeatures(box, { layers: [layer] });
  const item = pins.get(feature?.properties.k);
  const now = C.nowMs();
  if (item && item.f.data?.expires > now && active(item.row, now)) return item;
}
export function hover(p) {
  const item = find("hazards", p);
  if (!item) return;
  const { f, row } = item;
  return { title: row.title, text: C.tr(f.name) + " · " + label(f, row) };
}
export function hit(p, touch) {
  const item = find("hazards", p) || (touch && find("hazards", p, 8));
  if (!item) return false;
  show(item.f, item.row);
  return true;
}
export function area(p) {
  const item = find("hazard-fill", p);
  if (!item) return false;
  show(item.f, item.row);
  return true;
}

export function setup(ctx) {
  C = ctx;
  dates = new Intl.DateTimeFormat(C.locale, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  days = new Intl.DateTimeFormat(C.locale, { dateStyle: "medium", timeZone: "UTC" });
  numbers = new Intl.NumberFormat(C.locale, { maximumFractionDigits: 1 });
  C.map.on("moveend", () => update());
  C.map.on("idle", credits);
  document.addEventListener("visibilitychange", () => update(true));
  if (C.map.style?._loaded) update();
  else C.map.once("load", () => update());
}

async function refresh(f) {
  f.loading = true;
  const data = await C.liveJson("hazards?feed=" + f.id, 0);
  f.loading = false;
  const now = C.nowMs();
  if (data?.id === f.id && data.expires > now && data.source && Array.isArray(data.events)) {
    f.data = data;
    f.rows = data.events.filter(row => active(row, now)).sort((a, b) => (b.danger || b.level) - (a.danger || a.level) || b.start - a.start);
    f.retry = 0;
  } else f.retry = now + 60000;
  update(true);
}

// At most two questions at a time. Moving the map only checks which are due.
// Retire an expired alert even between refreshes, also in an open sheet.
export function update(changed = false) {
  clearTimeout(timer);
  if (document.hidden || !C.map.style?._loaded) return;
  const now = C.nowMs(), on = C.on(), open = C.sheet.hazardsOpen();
  let next = Infinity, free = 2 - feeds.filter(f => f.loading).length;
  if (on !== enabled) { enabled = on; changed = true; }
  for (const f of feeds) {
    if (f.data && f.data.expires <= now) { f.data = f.rows = null; changed = true; }
    if (f.rows?.some(row => !active(row, now))) { f.rows = f.rows.filter(row => active(row, now)); changed = true; }
    const wanted = (open && (!selection || selection.f === f)) || (on && inView(f));
    if (!wanted && !(on && f.data)) continue;
    if (f.data) {
      next = Math.min(next, f.data.expires);
      for (const row of f.rows) next = Math.min(next, row.end);
    } else if (f.retry > now) next = Math.min(next, f.retry);
    else if (!f.loading && free > 0) {
      // Even a warm cache counts towards the relay's per-address limit.
      if (nextRequest > now) next = Math.min(next, nextRequest);
      else { free--; nextRequest = now + 180; refresh(f); }
    }
  }
  if (changed) {
    draw();
    if (open) render(true);
  }
  if (!on) C.credit?.replaceChildren();
  if (Number.isFinite(next)) timer = setTimeout(() => update(), Math.max(50, next - now));
}

export function sources() {
  if (!pins.size || !C.map.getLayer("hazards")) return [];
  const visible = C.map.queryRenderedFeatures({ layers: ["hazards", "hazard-fill"] });
  return [...new Set(visible.map(x => pins.get(x.properties.k)?.f.id).filter(Boolean))];
}

// Keep the full credit in the sheet and Sources. These publishers also
// ask for a visible link on the map. Only count features actually drawn.
function credits() {
  if (!C.credit) return;
  const visible = new Set(sources()), links = [];
  for (const f of feeds) {
    if (!visible.has(f.id) || !f.data) continue;
    const s = f.data.source;
    if (f.id === "landslide-no" || f.id === "avalanche-no") links.push(link(s.credit, "https://www.varsom.no/"));
    else if (f.id === "volcano-is") links.push(link(s.name + " · " + days.format(f.data.updated), s.href));
    else if (f.id === "avalanche-alps" || f.id === "avalanche-ch" || f.id === "avalanche-by") links.push(link(s.name, s.href));
  }
  if (C.credit.textContent !== links.map(l => l.textContent).join("")) C.credit.replaceChildren(...links);
}

// The normal warning sheet. Keep upstream place names and bulletins as plain text.
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
function button(cls, text, click) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", click);
  return b;
}
function link(text, href) {
  if (!/^https:\/\//.test(href)) return el("span", "", text);
  return Object.assign(el("a", "", text), { href, target: "_blank", rel: "noopener noreferrer" });
}
function badge(f, row) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  svg.style.setProperty("--sign", paint(f, row));
  if (row?.danger === 5) svg.style.stroke = "white";
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[type(f)]);
  svg.append(path);
  return svg;
}
function label(f, row) {
  if (f.id === "earthquake") return "M " + numbers.format(row.magnitude);
  if (f.id === "volcano-is") return C.tr("Luftfahrt") + " " + row.status;
  if (f.id === "volcano-eonet") return C.tr("Dokumentierte Aktivität");
  if (row.status === "event") return C.tr("Ereignis");
  if (f.id === "landslide-no") return C.tr(["", "Gelb", "Orange", "Rot"][row.level]);
  return row.status.toUpperCase();
}
function timeText(f, row) {
  if (f.id === "volcano-nz") return C.tr("Abgerufen am {d}", { d: dates.format(f.data.updated) });
  if (f.id === "volcano-eonet") return days.format(row.start);
  const start = dates.format(row.start);
  if (type(f) === "volcano" || row.openEnded) return C.tr("Letzte Meldung am {d}", { d: start });
  return row.status === "event" ? start : start + " – " + dates.format(row.end);
}
function credit(f) {
  const s = f.data.source, c = el("p", "at-credit");
  c.append(link(s.name, s.href), " · ", link(s.license, s.licenseUrl));
  if (s.credit && s.name !== s.credit) c.append(el("br"), s.credit);
  return c;
}
function detail(body, f, row) {
  const tr = C.tr, state = el("div", "at-state"), facts = el("div", "at-warn-text");
  const parts = [f.id === "volcano" || f.id === "volcano-nz" ? tr("Boden") + " " + label(f, row) : label(f, row)];
  if (f.id === "earthquake") {
    if (Number.isFinite(row.depth)) parts.push(tr("Tiefe {n} km", { n: numbers.format(row.depth) }));
    parts.push(tr(row.reviewed ? "Geprüft" : "Automatisch"));
  }
  if (row.aviation) parts.push(tr("Luftfahrt") + " " + row.aviation);
  facts.append(el("b", "", parts.join(" · ")), el("span", "", timeText(f, row)));
  if (row.published) facts.append(el("span", "", tr("Veröffentlicht am {d}", { d: dates.format(row.published) })));
  if (row.observed) facts.append(el("span", "", tr("Beobachtet am {d}", { d: dates.format(row.observed) })));
  state.append(badge(f, row), facts);
  body.append(state);
  if (row.area && !selection.group && !(row.danger && row.group) && f.id !== "landslide-no") body.append(el("b", "", row.area));
  if (f.id === "landslide-no") body.append(el("b", "", row.title));
  if (row.detail) body.append(el("p", "hz-detail", row.detail));
  if (f.id === "landslide") body.append(el("p", "", tr("Seismisch erfasster Erdrutsch. Der Zeitpunkt bezieht sich auf das Ereignis.")));
  if (f.id === "landslide-nve") body.append(el("p", "", tr("Gemeldeter Anrisspunkt. Die Lage kann um bis zu 100 m abweichen.")));
  if (f.id === "ash") body.append(el("p", "", tr("Die Fläche zeigt eine Aschebeobachtung im Flugverkehr. Die Zeitspanne gilt für die SIGMET-Meldung.")));
  if (f.id === "volcano-eonet") body.append(el("p", "", tr("Die Datumsangabe gehört zum Katalogeintrag. Die Aktivität kann sich seither geändert haben.")));
  if (f.id === "tsunami-ptwc" && row.geometry) body.append(el("p", "", tr("Die Fläche zeigt das Warngebiet. Wie weit das Wasser an Land reicht, lässt sich daraus nicht ablesen.")));
  if (f.id.endsWith("-hk")) body.append(el("p", "", tr("Gebietsweite Meldung ohne genaue Position.")));
  if (row.danger) body.append(el("p", "at-credit", tr("Die Farbe zeigt die höchste Stufe im Gebiet. Beachte Höhenlage und Tageszeit im Bericht.")));
  if (type(f) === "avalanche") body.append(el("p", "at-credit", tr("Regionaler Hinweis. Für einzelne Hänge gelten die örtlichen Lawinenberichte.")));
  if (row.status !== "event") body.append(el("p", "at-credit", tr("Beachte die aktuellen Hinweise der Behörden vor Ort.")));
  const links = el("div", "at-links");
  if (row.url) links.append(link(tr("Originalmeldung"), row.url));
  if (f.id === "avalanche-ch") links.append(link(tr("Rückmeldung an das SLF"), "https://pro.slf.ch/reply/public/#/"));
  if (row.at && C.on() && !selection.group) links.append(button("at-hide", tr("Auf der Karte zeigen"), () => {
    C.sheet.closeSheet("hazards");
    C.map.easeTo({ center: row.at, zoom: Math.max(C.map.getZoom(), row.geometry ? 6 : 8), duration: C.still() ? 0 : 650 });
  }));
  body.append(links, credit(f));
  if (f.id !== "volcano-nz") body.append(el("p", "at-credit", tr("Abgerufen am {d}", { d: dates.format(f.data.updated) })));
  body.append(button("hz-back", tr("Alle Meldungen"), overview));
}

function list(body) {
  const tr = C.tr;
  for (const f of feeds) {
    // One entry per bulletin in the list, even if it has dozens of marked sites.
    const rows = [...new Map((f.rows || []).map(row => [row.group || row.id, row])).values()];
    const count = f.data ? rows.length || tr("Keine Meldung") : tr(f.loading || !f.retry ? "Wird geladen" : "Abruf fehlgeschlagen");
    const box = el("div", "hz-group"), text = el("span", "at-warn-text");
    text.append(el("b", "", tr(f.name)), el("span", "", tr(f.scope)));
    const b = button("hz-row at-warn", null, () => {
      expanded = expanded === f ? null : f;
      render(true);
    });
    b.append(badge(f, rows[0]), text, el("span", "hz-count", count));
    b.dataset.feed = f.id;
    b.disabled = !f.data;
    b.classList.toggle("hz-active", !!rows.length);
    b.setAttribute("aria-expanded", String(expanded === f));
    box.append(b);
    if (expanded === f && f.data) {
      for (const row of rows) {
        const name = row.group ? row.area : row.title;
        const r = button("hz-event", null, () => show(f, row, !!row.group));
        r.dataset.feed = key(f, row);
        r.append(el("b", "", label(f, row) + " · " + name), el("span", "", timeText(f, row)));
        box.append(r);
      }
      box.append(el("p", "at-credit", tr("Abgerufen am {d}", { d: dates.format(f.data.updated) })), credit(f));
    }
    body.append(box);
  }
  body.append(el("p", "at-credit", tr("Die Abdeckung ist regional unterschiedlich. Beachte die aktuellen Hinweise der Behörden vor Ort.")));
}

function render(keep) {
  const focus = keep && document.activeElement?.dataset.feed;
  const body = el("div", "hz-body"), tr = C.tr, f = selection?.f;
  const row = f?.rows?.find(x => x.id === selection.id);
  if (row) {
    detail(body, f, row);
    const title = f.id === "landslide-no" ? row.area || tr(f.name) : selection.group ? tr(f.name) : row.title;
    if (selection.group) body.firstChild.after(el("b", "", row.area));
    C.sheet.showHazards(title === tr(f.name) ? f.data.source.name : tr(f.name) + " · " + f.data.source.name, title, body, keep);
  } else {
    if (selection) {
      body.append(el("p", "at-credit", tr(selection.f.loading ? "Wird geladen" : "Diese Meldung ist nicht mehr verfügbar.")));
      body.append(button("hz-back", tr("Alle Meldungen"), overview));
    } else list(body);
    C.sheet.showHazards(null, tr("Naturgefahren"), body, keep);
    if (focus) body.querySelector('[data-feed="' + CSS.escape(focus) + '"]')?.focus({ preventScroll: true });
  }
}
function show(f, row, group = false) {
  selection = { f, id: row.id, group };
  render(false);
}
export function overview() {
  selection = expanded = null;
  render(false);
  update();
}
