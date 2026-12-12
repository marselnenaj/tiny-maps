#!/usr/bin/env python3
"""OpenStreetMap data for the landmark models of Austria and the world (scripts/landmarks_world.py): around each
landmark every building, building part, tower, bridge and bridge support with its tags and geometry. Writes
data/landmarks/world.osm.json (not in the repository: fetched again in a minute), one entry per site. A site already
in the file is kept unless it is named.

usage: fetch_landmarks_world.py [site ...]"""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "landmarks", "world.osm.json")
API = os.environ.get("OVERPASS", "https://overpass-api.de/api/interpreter")

# site: latitude, longitude (about the middle, only to ask around), radius in metres
SITES = {
    "schoenbrunn": (48.1848, 16.3122, 170), "gloriette": (48.1783, 16.3087, 90), "belvedere": (48.1915, 16.3809, 100),
    "staatsoper": (48.2030, 16.3691, 90), "riesenrad": (48.2166, 16.3959, 70), "donauturm": (48.2403, 16.4099, 60),
    "khm": (48.2038, 16.3616, 120), "uhrturm": (47.0736, 15.4377, 50), "goldenes-dachl": (47.2686, 11.3933, 45),
    "hohensalzburg": (47.7950, 13.0477, 190), "aec": (48.3097, 14.2843, 90),
    "eiffel": (48.85826, 2.29450, 110), "brandenburger-tor": (52.51627, 13.37770, 60), "fernsehturm": (52.52082, 13.40942, 70),
    "big-ben": (51.50073, -0.12463, 40), "tower-bridge": (51.5055, -0.07536, 190), "colosseum": (41.8902, 12.4922, 120),
    "sagrada-familia": (41.4036, 2.1744, 90), "empire-state": (40.74844, -73.98566, 80),
    "statue-of-liberty": (40.68925, -74.0445, 110), "golden-gate": (37.8199, -122.4783, 1500),
    "sydney-opera": (-33.8568, 151.2153, 150), "tokyo-tower": (35.65858, 139.74543, 70), "petronas": (3.15785, 101.7117, 110),
}


def query(lat, lon, r):
    a = f"(around:{r},{lat},{lon})"
    keys = ['[building]', '["building:part"]', '[man_made]', '["bridge:support"]', '[historic]']
    big = r > 500   # (a bridge two kilometres long: only the bridge itself, not every house of the shore)
    if big:
        keys = ['[man_made~"bridge|tower"]', '["bridge:support"]', '[bridge][highway~"motorway|trunk|primary"]']
    body = "".join(f"nwr{a}{k};" for k in keys)
    return f"[out:json][timeout:40];({body});out geom;"


def main():
    want = sys.argv[1:]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    data = json.load(open(OUT)) if os.path.exists(OUT) else {}
    for site, (lat, lon, r) in SITES.items():
        if (want and site not in want) or (not want and site in data):
            continue
        req = urllib.request.Request(API, data=urllib.parse.urlencode({"data": query(lat, lon, r)}).encode(),
                                     headers={"User-Agent": "landmark-models/1.0 (open data map)"})
        for attempt in range(3):
            try:
                els = json.load(urllib.request.urlopen(req, timeout=60))["elements"]
                break
            except Exception as e:  # noqa: BLE001
                print(site, "again:", e)
                time.sleep(6 + 6 * attempt)
        else:
            print(site, "not fetched")
            continue
        data[site] = els
        json.dump(data, open(OUT, "w"), separators=(",", ":"))
        print(site, len(els), "elements")
        time.sleep(1.5)


if __name__ == "__main__":
    main()
