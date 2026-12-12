// Dedicated "Live-Öffis weltweit" Explorer Sheet (Bogen: "03 · Live-Öffis Explorer (100+ Städte)").
// Lazy-loaded on first click so initial map load stays lean; scales smoothly from 15 to 200+ cities across
// 5 continents with instant search, continent filter pills, nearest live cities to the map center, and
// 1-click fly-to (WORLD) or navigation (/slug).

const REGIONS = [
  { key: "Öffis in Europa", short: "Europa" },
  { key: "Öffis in Amerika", short: "Amerika" },
  { key: "Öffis in Asien", short: "Asien" },
  { key: "Öffis in Ozeanien", short: "Ozeanien" },
  { key: "Öffis in Afrika", short: "Afrika" },
];

export function regionOf(f) {
  if (f.region) return f.region;
  const lon = f.start?.[0] ?? 0, lat = f.start?.[1] ?? 0;
  if (lon < -25) return "Öffis in Amerika";
  if (lon >= 105 && lat < -10) return "Öffis in Ozeanien";
  if (lon >= -25 && lon < 55 && lat < 35) return "Öffis in Afrika";
  if (lon > 45) return "Öffis in Asien";
  return "Öffis in Europa";
}

function modeText(modes, tr) {
  if (!Array.isArray(modes) || !modes.length) return "";
  const out = [];
  if (modes.includes(1)) out.push("U");
  if (modes.includes(2)) out.push("S");
  if (modes.includes(0)) out.push(tr("Bim"));
  if (modes.includes(3)) out.push("Bus");
  return out.join(", ");
}

function distKm([lon1, lat1], [lon2, lat2]) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export async function setup(ctx) {
  const { makeSheet, map, tr, locale, placeName, feeds, world, currentSlug, onPick, onSources, opener, css } = ctx;
  if (css && !document.querySelector(`link[href="${css}"]`)) {
    await new Promise((resolve) => {
      const link = document.createElement("link");
      link.rel = "stylesheet"; link.href = css;
      link.onload = link.onerror = resolve;
      setTimeout(resolve, 2000);
      document.head.append(link);
    });
  }

  const el = document.createElement("section");
  el.className = "lce";
  el.id = "liveCitiesSheet";
  el.hidden = true;
  el.tabIndex = -1;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", tr("Live-Öffis weltweit"));

  // Build normalized city entries (Wien + all world live feeds)
  const wienCoord = [16.3725, 48.2085];
  const entries = [
    {
      slug: "wien", name: "Wien", label: placeName("Wien"),
      start: wienCoord, zoom: 15.4, source: "Wiener Linien",
      colour: "#E3000F", modes: [0, 1, 2, 3], region: "Öffis in Europa", isWien: true,
    },
    ...Object.entries(feeds).filter(([, f]) => f.page === "world").map(([slug, f]) => ({
      slug, name: f.name, label: placeName(f.name),
      start: f.start, zoom: f.zoom || 15.4, source: f.source || "",
      colour: f.colours?.bus || f.colours?.tram || f.colours?.metro || "#FF3D8F",
      modes: f.modes || [], region: regionOf(f), isWien: false,
    })),
  ];
  entries.sort((a, b) => a.label.localeCompare(b.label, locale, { sensitivity: "base" }));
  for (const e of entries) {
    e.modesStr = modeText(e.modes, tr);
    e.searchKey = `${e.label} ${e.name} ${e.slug} ${e.source} ${e.modesStr} ${e.region}`.toLowerCase();
  }

  // Header
  const head = document.createElement("div"); head.className = "lce-head";
  const titleWrap = document.createElement("div"); titleWrap.className = "lce-title-wrap";
  const pulse = document.createElement("span"); pulse.className = "lce-pulse"; pulse.setAttribute("aria-hidden", "true");
  const h2 = document.createElement("h2"); h2.textContent = tr("Live-Öffis weltweit");
  const total = document.createElement("span"); total.className = "lce-total";
  total.textContent = `${entries.length}`;
  titleWrap.append(pulse, h2, total);
  const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "lce-close";
  closeBtn.setAttribute("aria-label", tr("Schließen")); closeBtn.textContent = "×";
  head.append(titleWrap, closeBtn);

  // Search + Continent Pills
  const bar = document.createElement("div"); bar.className = "lce-bar";
  const swrap = document.createElement("div"); swrap.className = "lce-search-wrap";
  const sico = document.createElement("span"); sico.className = "lce-search-ico"; sico.setAttribute("aria-hidden", "true"); sico.textContent = "⌕";
  const search = document.createElement("input");
  search.type = "search"; search.className = "lce-search";
  search.placeholder = tr("Stadt oder Betreiber suchen…");
  search.setAttribute("aria-label", tr("Stadt oder Betreiber suchen…"));
  search.autocomplete = "off"; search.spellcheck = false;
  swrap.append(sico, search);

  const pills = document.createElement("div"); pills.className = "lce-pills";
  let activeRegion = "all";
  const pillEls = [];
  const mkPill = (id, label, count) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "lce-pill";
    b.dataset.reg = id; b.setAttribute("aria-pressed", String(id === activeRegion));
    b.textContent = `${label} · ${count}`;
    b.addEventListener("click", () => {
      activeRegion = id;
      for (const p of pillEls) p.setAttribute("aria-pressed", String(p.dataset.reg === activeRegion));
      render();
    });
    pillEls.push(b); pills.append(b);
  };
  mkPill("all", tr("Alle"), entries.length);
  for (const r of REGIONS) {
    const n = entries.filter((e) => e.region === r.key).length;
    if (n) mkPill(r.key, tr(r.short), n);
  }
  bar.append(swrap, pills);

  // Scroll body
  const body = document.createElement("div"); body.className = "lce-body";

  // Footer
  const foot = document.createElement("div"); foot.className = "lce-foot";
  const footTxt = document.createElement("span");
  footTxt.textContent = tr("Offene Daten · On-Demand geladen");
  const footBtn = document.createElement("button"); footBtn.type = "button"; footBtn.className = "lce-foot-btn";
  footBtn.textContent = `${tr("Quellen")} ›`;
  footBtn.addEventListener("click", () => { close(); onSources?.(); });
  foot.append(footTxt, footBtn);

  el.append(head, bar, body, foot);
  (document.getElementById("app") || document.body).append(el);

  const makeCard = (e, extraMeta = "") => {
    const a = document.createElement("a");
    a.className = "lce-card";
    a.href = `/${e.slug}`;
    if (currentSlug?.() === e.slug) a.dataset.here = "1";
    a.addEventListener("click", (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
      if (onPick?.(e, ev)) { ev.preventDefault(); close(); }
    });
    const main = document.createElement("span"); main.className = "lce-card-main";
    const dot = document.createElement("span"); dot.className = "lce-dot"; dot.style.setProperty("--op", e.colour);
    const tx = document.createElement("span"); tx.className = "lce-card-text";
    const nm = document.createElement("span"); nm.className = "lce-city"; nm.textContent = e.label;
    const mt = document.createElement("span"); mt.className = "lce-meta";
    mt.textContent = extraMeta || [e.source, e.modesStr].filter(Boolean).join(" · ");
    tx.append(nm, mt);
    main.append(dot, tx);
    const ch = document.createElement("span"); ch.className = "lce-chev"; ch.setAttribute("aria-hidden", "true"); ch.textContent = "›";
    a.append(main, ch);
    return a;
  };

  function render() {
    body.textContent = "";
    const q = search.value.trim().toLowerCase();

    // "In der Nähe deiner Karte" when not searching and viewing "all"
    if (!q && activeRegion === "all" && map) {
      const c = map.getCenter();
      const near = entries
        .map((e) => ({ e, km: distKm([c.lng, c.lat], e.start) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);
      if (near.length) {
        const sec = document.createElement("div"); sec.className = "lce-sec";
        const sh = document.createElement("div"); sh.className = "lce-sec-head";
        const st = document.createElement("h3"); st.className = "lce-sec-title"; st.textContent = tr("In der Nähe");
        sh.append(st);
        const grid = document.createElement("div"); grid.className = "lce-near";
        for (const { e, km } of near) {
          const distLabel = km < 1 ? "0 km" : `${Math.round(km).toLocaleString(locale)} km`;
          grid.append(makeCard(e, `${e.source} · ${distLabel}`));
        }
        sec.append(sh, grid);
        body.append(sec);
      }
    }

    const filtered = entries.filter((e) => (activeRegion === "all" || e.region === activeRegion) && (!q || e.searchKey.includes(q)));
    if (!filtered.length) {
      const empty = document.createElement("div"); empty.className = "lce-empty";
      empty.textContent = tr("Keine Live-Stadt gefunden.");
      body.append(empty);
      return;
    }

    const groups = activeRegion === "all" ? REGIONS : REGIONS.filter((r) => r.key === activeRegion);
    for (const r of groups) {
      const part = filtered.filter((e) => e.region === r.key);
      if (!part.length) continue;
      const sec = document.createElement("div"); sec.className = "lce-sec";
      const sh = document.createElement("div"); sh.className = "lce-sec-head";
      const st = document.createElement("h3"); st.className = "lce-sec-title";
      st.textContent = `${tr(r.short)} · ${part.length}`;
      sh.append(st);
      if (world && sec === body.firstChild || (!body.querySelector(".lce-grid"))) {
        const hint = document.createElement("span"); hint.className = "lce-sec-hint";
        hint.textContent = tr("Klick fliegt direkt hin");
        sh.append(hint);
      }
      const grid = document.createElement("div"); grid.className = "lce-grid";
      for (const e of part) grid.append(makeCard(e));
      sec.append(sh, grid);
      body.append(sec);
    }
  }

  search.addEventListener("input", render);

  let isOpen = false;
  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    el.hidden = true;
    el.classList.remove("expanded");
    document.body.classList.remove("lce-open", "lce-full");
  };
  makeSheet(el, {
    states: ["full", "half"],
    head: ".lce-head",
    scrollers: ".lce-body",
    outside: true,
    opener,
    get: () => (el.classList.contains("expanded") ? "full" : "half"),
    set: (s) => { el.classList.toggle("expanded", s === "full"); document.body.classList.toggle("lce-full", s === "full"); },
    close,
  });
  closeBtn.addEventListener("click", close);
  el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });

  function open() {
    if (isOpen) { close(); return; }
    isOpen = true;
    render();
    el.hidden = false;
    document.body.classList.add("lce-open");
    if (innerWidth > 640) setTimeout(() => search.focus({ preventScroll: true }), 40);
  }

  return { open, close, isOpen: () => isOpen, count: entries.length };
}
