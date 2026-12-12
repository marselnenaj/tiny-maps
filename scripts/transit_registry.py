#!/usr/bin/env python3
"""Merge regional live-transit wave manifests (data/transit-waves/*.json) cleanly and conflict-free into:
  - site/data/feeds.json
  - relay/rail.mjs      (// >>> wave-raw ... // <<< wave-raw)
  - site/sources.mjs    (// >>> wave-sources ... // <<< wave-sources)
  - relay/og.mjs        (// >>> wave-cities ... // <<< wave-cities)

Each regional Claude wave writes ONLY its own data/transit-waves/<wave>.json plus site/data/<slug>/{transit2,rt-index}.json,
then runs `python3 -I scripts/transit_registry.py` to compile and validate everything without touching shared files by hand.

Wave manifest schema (data/transit-waves/<wave>.json):
{
  "wave": "eu-france",
  "raw": {
    "fr-lyon-tcl": {
      "credit": "SYTRAL Mobilités / transport.data.gouv.fr",
      "licence": "Licence Ouverte 2.0",
      "every": 30000,
      "url": "https://...",
      "headers": { "Accept-Encoding": "gzip" }
    }
  },
  "cities": {
    "lyon": {
      "name": "Lyon",
      "tz": "Europe/Paris",
      "page": "world",
      "start": [4.8357, 45.7640],
      "zoom": 15.4,
      "bounds": [[4.72, 45.68], [4.97, 45.83]],
      "gtfs": "https://...",
      "modes": [0, 1, 3],
      "licence": "Licence Ouverte 2.0",
      "licenceUrl": "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
      "credit": "SYTRAL Mobilités, Licence Ouverte 2.0",
      "creditUrl": "https://transport.data.gouv.fr/...",
      "colours": { "bus": "#E2001A", "tram": "#8E258D", "metro": "#E2001A" },
      "rt": { "kind": "gtfsrt", "via": "relay", "relay": "/raw/fr-lyon-tcl", "every": 30, "fresh": 15 },
      "deps": true,
      "desc": "Lyon as a 3D map with a video game look: ...",
      "source": "TCL",
      "sourceIcon": "tram-front"
    }
  }
}
"""
import glob
import json
import os
import re
import sys
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WAVES_DIR = os.path.join(ROOT, "data", "transit-waves")
BASE_CITY_SLUGS = {
    "wien", "helsinki", "oslo", "london", "zagreb", "krefeld", "berlin",
    "amsterdam", "rom", "boston", "philadelphia", "denver", "seattle", "atlanta", "kuala-lumpur",
}
MAX_FILE_BYTES = 15 * 1024 * 1024


def replace_block(path, start_marker, end_marker, body):
    text = open(path, encoding="utf-8").read()
    pat = re.compile(rf"({re.escape(start_marker)}\n)([\s\S]*?)([ \t]*{re.escape(end_marker)})")
    m = pat.search(text)
    assert m, f"markers {start_marker} .. {end_marker} missing in {path}"
    new_text = text[:m.start(2)] + body + text[m.start(3):]
    if new_text != text:
        open(path, "w", encoding="utf-8").write(new_text)


def js_str(s):
    return json.dumps(s, ensure_ascii=False)


def main():
    prepare = "--prepare" in sys.argv[1:]
    os.makedirs(WAVES_DIR, exist_ok=True)
    cities_at = json.load(open(os.path.join(ROOT, "site", "data", "cities.json"), encoding="utf-8"))
    land = json.load(open(os.path.join(ROOT, "site", "data", "welt", "laender.json"), encoding="utf-8"))
    capitals = json.load(open(os.path.join(ROOT, "site", "data", "welt", "staedte.json"), encoding="utf-8"))
    land_taken = {x for L in land for x in [L["s"], *L.get("al", [])]}
    cap_alias_to_canon = {a: c["s"] for c in capitals if c.get("s") for a in c.get("al", [])}

    feeds_path = os.path.join(ROOT, "site", "data", "feeds.json")
    existing_feeds = json.load(open(feeds_path, encoding="utf-8"))
    base_feeds = {k: v for k, v in existing_feeds.items() if k in BASE_CITY_SLUGS}

    # Existing hardcoded RAW ids in relay/rail.mjs (outside wave-raw)
    rail_path = os.path.join(ROOT, "relay", "rail.mjs")
    rail_src = open(rail_path, encoding="utf-8").read()
    rail_before_wave = re.sub(r"// >>> wave-raw[\s\S]*?// <<< wave-raw", "", rail_src)
    base_raw_ids = set(re.findall(r'"([a-z0-9-]+)":\s*\{\s*credit:', rail_before_wave))

    wave_files = sorted(glob.glob(os.path.join(WAVES_DIR, "*.json")))
    merged_raw = {}
    merged_cities = {}
    errors = []

    for wf in wave_files:
        rel = os.path.relpath(wf, ROOT)
        try:
            data = json.load(open(wf, encoding="utf-8"))
        except Exception as e:
            errors.append(f"{rel}: invalid JSON: {e}")
            continue
        for rid, cfg in (data.get("raw") or {}).items():
            if not re.fullmatch(r"[a-z0-9-]+", rid):
                errors.append(f"{rel}: raw id {rid!r} invalid")
                continue
            if rid in base_raw_ids:
                continue  # allow waves to reference existing shared feeds like nl-ovapi
            url = cfg.get("url", "")
            if not isinstance(url, str) or not url.startswith("https://"):
                errors.append(f"{rel}: raw {rid} url must be https://")
                continue
            every = int(cfg.get("every", 0))
            if every < 25000:
                errors.append(f"{rel}: raw {rid} every={every} must be >= 25000 ms")
                continue
            if not cfg.get("credit") or not cfg.get("licence"):
                errors.append(f"{rel}: raw {rid} missing credit or licence")
                continue
            if rid in merged_raw and merged_raw[rid]["url"] != url:
                errors.append(f"{rel}: duplicate raw id {rid} with conflicting url")
                continue
            merged_raw[rid] = cfg

        for slug, cfg in (data.get("cities") or {}).items():
            if not re.fullmatch(r"[a-z0-9-]+", slug):
                errors.append(f"{rel}: city slug {slug!r} invalid")
                continue
            if slug in BASE_CITY_SLUGS or slug in cities_at:
                errors.append(f"{rel}: city slug {slug!r} collides with base/AT city")
                continue
            if slug in land_taken:
                errors.append(f"{rel}: city slug {slug!r} collides with country page in laender.json (pick e.g. {slug}-stadt or {slug}-city)")
                continue
            if slug in cap_alias_to_canon:
                errors.append(f"{rel}: city slug {slug!r} is a capital alias; use canonical German slug {cap_alias_to_canon[slug]!r} from staedte.json")
                continue
            if slug in merged_cities:
                errors.append(f"{rel}: duplicate city slug {slug!r}")
                continue
            for req in ("name", "tz", "start", "bounds", "gtfs", "modes", "licence", "credit", "creditUrl", "colours", "rt", "desc", "source"):
                if req not in cfg or cfg[req] in (None, "", []):
                    errors.append(f"{rel}: city {slug} missing required field {req!r}")
            rt = cfg.get("rt") or {}
            if rt.get("kind") not in ("gtfsrt", "gtfsrt-tu", "hfp", "tfl", "transitous"):
                errors.append(f"{rel}: city {slug} invalid rt.kind {rt.get('kind')!r}")
            if int(rt.get("every", 0)) < 25:
                errors.append(f"{rel}: city {slug} rt.every={rt.get('every')} must be >= 25 s")
            if rt.get("relay"):
                rkey = rt["relay"].removeprefix("/raw/")
                if rt["relay"].startswith("/raw/") and rkey not in base_raw_ids and rkey not in merged_raw:
                    errors.append(f"{rel}: city {slug} references unknown relay {rt['relay']}")
            # Check compiled timetable + rt-index files (skipped in --prepare mode before running scripts/transit.py)
            if not prepare:
                cdir = os.path.join(ROOT, "site", "data", slug)
                for fname in ("transit2.json", "rt-index.json"):
                    fp = os.path.join(cdir, fname)
                    if not os.path.isfile(fp):
                        errors.append(f"{rel}: city {slug} missing {os.path.relpath(fp, ROOT)}")
                    else:
                        sz = os.path.getsize(fp)
                        if sz < 100:
                            errors.append(f"{rel}: city {slug} {fname} is suspiciously small ({sz} B)")
                        elif sz > MAX_FILE_BYTES:
                            errors.append(f"{rel}: city {slug} {fname} is {sz / 1e6:.1f} MB > 15 MB limit (tighten bounds!)")
            merged_cities[slug] = cfg

    if errors:
        for e in errors:
            print("ERROR:", e, file=sys.stderr)
        sys.exit(1)

    # 1. Write site/data/feeds.json (base + wave cities)
    out_feeds = dict(base_feeds)
    for slug in sorted(merged_cities):
        c = {k: v for k, v in merged_cities[slug].items() if k != "sourceIcon"}
        c.setdefault("page", "world")
        c.setdefault("zoom", 15.4)
        c.setdefault("deps", True)
        out_feeds[slug] = c
    open(feeds_path, "w", encoding="utf-8").write(json.dumps(out_feeds, indent=1, ensure_ascii=False) + "\n")

    # 2. Update relay/rail.mjs wave-raw block
    raw_lines = []
    for rid in sorted(merged_raw):
        r = merged_raw[rid]
        hdrs = {"User-Agent": "__UA__", "Accept-Encoding": "gzip", **(r.get("headers") or {})}
        hdr_parts = []
        for hk, hv in hdrs.items():
            hdr_parts.append(f"{js_str(hk)}: TRANSITOUS_UA" if hv == "__UA__" else f"{js_str(hk)}: {js_str(hv)}")
        extra = ""
        if r.get("type"):
            extra += f", type: {js_str(r['type'])}"
        if r.get("budget"):
            extra += f", budget: {int(r['budget'])}"
        raw_lines.append(
            f"  {js_str(rid)}: {{ credit: {js_str(r['credit'])}, licence: {js_str(r['licence'])}, every: {int(r['every'])}{extra},\n"
            f"    url: {js_str(r['url'])}, headers: {{ {', '.join(hdr_parts)} }} }},"
        )
    replace_block(rail_path, "// >>> wave-raw (scripts/transit_registry.py)", "// <<< wave-raw", ("\n".join(raw_lines) + "\n") if raw_lines else "")

    # 3. Update site/sources.mjs wave-sources block
    src_path = os.path.join(ROOT, "site", "sources.mjs")
    src_lines = []
    for slug in sorted(merged_cities):
        c = merged_cities[slug]
        sid = f"live-{slug}"
        icon = c.get("sourceIcon") or ("tram-front" if any(m in (0, 1, 2) for m in c["modes"]) else "bus")
        lic_name = c["licence"]
        lic_url = c.get("licenceUrl") or c["creditUrl"]
        if lic_name == "CC BY 4.0":
            lic_expr = "CC_BY"
        elif lic_name in ("CC0 1.0", "CC0"):
            lic_expr = "CC0"
        elif lic_name in ("ODbL", "ODbL 1.0"):
            lic_expr = "ODBL"
        elif lic_name in ("NLOD", "NLOD 2.0"):
            lic_expr = "NLOD"
        else:
            lic_expr = f"{{ name: {js_str(lic_name)}, href: {js_str(lic_url)} }}"
        what_str = "Öffis in " + c["name"] + ", live"
        src_lines.append(
            f"  {{ id: {js_str(sid)}, group: \"oeffis\", name: {js_str(c['source'])}, icon: {js_str(icon)}, href: {js_str(c['creditUrl'])},\n"
            f"    what: {js_str(what_str)}, lic: {lic_expr}, credit: {js_str(c['credit'])}, when: [{js_str('city:' + slug)}] }},"
        )
    replace_block(src_path, "// >>> wave-sources (scripts/transit_registry.py)", "// <<< wave-sources", ("\n".join(src_lines) + "\n") if src_lines else "")

    # 4. Update relay/og.mjs wave-cities block
    og_path = os.path.join(ROOT, "relay", "og.mjs")
    og_lines = [f"  {js_str(slug)}: {js_str(merged_cities[slug]['name'])}," for slug in sorted(merged_cities)]
    replace_block(og_path, "// >>> wave-cities (scripts/transit_registry.py)", "// <<< wave-cities", ("\n".join(og_lines) + "\n") if og_lines else "")

    # Collect summary + hosts
    hosts = set()
    for r in merged_raw.values():
        hosts.add(urllib.parse.urlparse(r["url"]).hostname)
    total_mb = sum(
        os.path.getsize(os.path.join(ROOT, "site", "data", s, f))
        for s in merged_cities for f in ("transit2.json", "rt-index.json")
    ) / 1e6
    print(f"transit_registry ok: {len(wave_files)} waves, {len(merged_cities)} new cities ({len(out_feeds) - 1} world live total), {len(merged_raw)} new raw feeds, {total_mb:.1f} MB")
    if hosts:
        print("new relay hosts:", ",".join(sorted(hosts)))


if __name__ == "__main__":
    main()
