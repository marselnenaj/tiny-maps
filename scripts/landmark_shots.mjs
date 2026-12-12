// Pictures of the landmark models in the real page (docs/landmarks.md), in the sandboxed browser against the local
// server: each view in each look, with the page's console and WebGL errors and what the layer hid.
//   node scripts/landmark_shots.mjs <playwright-core dir> <base url> <out dir> <views.json> [ids,...]
//   LOOKS=spiel,real,pergament   the looks to draw (default spiel)
//   SUN=38,150                   Realistisch's sun: elevation, azimuth (SUN=-8,300 for the night)
//   SIZE=800x620                 the window
// views.json: [{ id, at: [lon, lat], z, bearing, pitch, path }] (path: the page, "/" the world, "/wien")
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { launch } from "./browser.mjs";

const [pwDir, base, out, viewsFile, only = ""] = process.argv.slice(2);
if (!pwDir || !base || !out || !viewsFile) { console.error("usage: node scripts/landmark_shots.mjs <playwright-core dir> <base url> <out dir> <views.json> [ids]"); process.exit(2); }
const { chromium } = createRequire(import.meta.url)(pwDir);
const looks = (process.env.LOOKS || "spiel").split(",");
const [W, H] = (process.env.SIZE || "800x620").split("x").map(Number);
const [el, az] = (process.env.SUN || "38,150").split(",").map(Number);
const views = JSON.parse(await readFile(viewsFile, "utf8")).filter((v) => !only || only.split(",").some((o) => v.id === o || v.id.startsWith(o + "-")));
const browser = await launch(chromium, [Number(new URL(base).port)]);
await mkdir(out, { recursive: true });
let bad = 0;

for (const look of looks) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: "de-AT" });
  await ctx.addInitScript(([l, s]) => { localStorage.setItem("tv-look", l); localStorage.setItem("tv-air", "off"); localStorage.setItem("tv-veh", "off"); window.__realSun = s; }, [look, { el, az }]);
  let page = null, path = null;
  const logs = [];
  for (const v of views) {
    const hash = `#map=${v.z}/${v.at[1]}/${v.at[0]}/${v.bearing || 0}/${v.pitch ?? 55}`;
    if (!page || path !== (v.path || "/")) {
      if (page) await page.close();
      page = await ctx.newPage(); path = v.path || "/";
      page.on("pageerror", (e) => logs.push("pageerror " + String(e).slice(0, 200)));
      page.on("console", (m) => { if ((m.type() === "error" || /WebGL|GL_|shader/i.test(m.text())) && !/404|Failed to load resource|net::ERR/.test(m.text())) logs.push(m.type() + " " + m.text().slice(0, 200)); });
      await page.goto(`${base}${path}?test${hash}`, { waitUntil: "load" });
      await page.waitForFunction(() => { const m = window.__tv?.map; return document.documentElement.dataset.map === "ready" && m && m.loaded(); }, null, { timeout: 45000 }).catch(() => logs.push("map never ready"));
    }
    // (the middle of the view beside the side panel, which covers the left 250 px)
    await page.evaluate((v) => window.__tv.map.jumpTo({ center: v.at, zoom: v.z, bearing: v.bearing || 0, pitch: v.pitch ?? 55, padding: { left: 250, top: 0, right: 0, bottom: 0 } }), v);
    // the model's file, the tiles under it, the scan for the houses it stands in for, then the frame at rest
    const lm = v.lm === undefined ? v.id.split("-").slice(0, v.id.split("-").length > 1 && /^\d|^[a-z]$/.test(v.id.split("-").at(-1)) ? -1 : undefined).join("-") : v.lm;
    if (lm) await page.waitForFunction((id) => window.__tv.landmarks?.state?.()[id] === 2, lm, { timeout: 40000 }).catch(() => logs.push(v.id + ": model not loaded"));
    await page.waitForFunction(() => { const m = window.__tv.map; return m.loaded() && m.areTilesLoaded(); }, null, { timeout: 30000 }).catch(() => logs.push(v.id + ": tiles still loading"));
    // (the layer looks for the houses under a model when the map comes to rest, then the map draws without them)
    for (let k = 0; k < 2; k++) {
      await page.evaluate(() => new Promise((res) => { const m = window.__tv.map; const t = setTimeout(() => res("busy"), 15000); m.once("idle", () => { clearTimeout(t); res("idle"); }); m.triggerRepaint(); }));
      await page.waitForTimeout(v.wait || 700);
    }
    // the map's own houses still standing where the model does: their middle in its footprint, or most of their
    // corners, and not among the hidden (none may be left: they would be drawn through the model)
    const under = await page.evaluate((id) => {
      const L = window.__tv.landmarks, e = L?.list().find((x) => x.id === id);
      if (!e || e.state !== 2) return null;
      const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
      const hid = new Set(L.hide()), left = [];
      for (const f of window.__tv.map.querySourceFeatures("omt", { sourceLayer: "building" })) {
        const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        if (f.properties.hide_3d === true || hid.has(f.id)) continue;
        for (const [r] of polys) {
          let x = 0, y = 0;
          for (const p of r.slice(0, -1)) { x += p[0]; y += p[1]; }
          const mid = e.cut.some((c) => inRing([x / (r.length - 1), y / (r.length - 1)], c)), share = r.filter((p) => e.cut.some((c) => inRing(p, c))).length / r.length;
          if (mid || share > 0.6) left.push(`${f.id}:${g.type}${polys.length > 1 ? polys.length : ""}:${share.toFixed(2)}:h${f.properties.render_height}`);
        }
      }
      return left;
    }, lm);
    if (under?.length) logs.push(`${under.length} houses left under the model: ${[...new Set(under)].slice(0, 4).join(" ")}`);
    const info = await page.evaluate(() => ({ hidden: window.__tv.landmarks?.hide().length ?? -1, glErr: window.__tv.map.painter?.context?.gl?.getError?.() ?? 0,
      on: Object.keys(window.__tv.map.style._layers).find((k) => /^(mini-roof|real-roof|stile-)/.test(k)) || "spiel", bkm: !!window.__tv.map.getLayer("haus-wien") && window.__tv.map.getLayoutProperty("haus-wien", "visibility") !== "none" }));
    await page.screenshot({ path: `${out}/${v.id}.${look}.png` });
    const mine = logs.splice(0);
    if (mine.length || info.glErr) bad++;
    console.log(`${v.id} ${look} (drawn: ${info.on}${info.bkm ? ", city model" : ""}) hidden=${info.hidden} gl=${info.glErr}${mine.length ? " | " + mine.join(" | ") : ""}`);
  }
  await ctx.close();
}
await browser.close();
console.log(bad ? `${bad} views with errors` : "no console or WebGL errors");
