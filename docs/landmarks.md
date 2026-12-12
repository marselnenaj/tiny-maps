# Landmarks in 3D

Vienna's main government buildings are drawn as their own models instead of plain blocks: the **Parlament**, the
**Rathaus**, the **Hofburg** (with the Federal President's office in the Leopoldinischer Trakt and the Neue Burg) and
the **Bundeskanzleramt**. They show from city zoom (13) in Wien, tilted and from above, with or without the detailed
buildings setting, and take the place of the map's own blocks for those buildings (nothing is drawn twice). A tap on
one opens its card.

## How it works

- `scripts/fetch_landmarks.py` reads the OpenStreetMap data around the landmarks (buildings, building parts with their
  heights and roof shapes, fountains, statues, flagpoles, walls, footways) into `data/wien/landmarks.osm.json` (not in
  the repository).
- `scripts/landmarks.py` (with the models in `scripts/landmark_models.py` and a small polygon triangulator in
  `scripts/earcut.py`) builds each model in metres east, north and up of its anchor and writes
  `site/data/wien/landmarks.json` (where each one stands, its footprint, the map tiles' building ids it stands in
  for, its colours and its windows) and `site/data/wien/landmarks/<id>.bin`. It needs Stadt Wien's building model in
  `site/data/wien/bkm/` (`scripts/fetch_bkm.py`), or `BKM=<dir>`.
- `site/landmarks.mjs` is one MapLibre custom layer for all of them. It loads a model when it comes into view,
  draws it in the same depth as the map's houses and the vehicles (a tram on the Ring passes in front of the
  Parlament), lights it with the map's own light for extruded houses and paints the windows in the shader. The
  columns, statues and balustrades are drawn from zoom 16, simple stand-ins further out. The layer asks for no frames
  of its own and does nothing while no model is in view.
- `site/app.js` starts it in Wien, leaves the models' buildings out of the tiles' houses (`houseFilter`) and of the
  building model's parts (`bkmUpdate`), and opens a card on a tap.

## In the map's looks (2026-12-08)

- **Game look**: as built, tilted and from straight above, with and without the detailed buildings.
- **Miniatur and Realistisch** (the photo looks) give their houses plaster walls and a roof lid in a key colour (red
  and blue equal, green the height) that their roof pass replaces with the photo straight under it. The models do the
  same: their roofs facing up (slate, copper, tiles, the glass roofs) are drawn in that key while the look's pass runs
  (`keyed` of each look: Miniatur from zoom 13.6 with lids on the screen; Realistisch also not in the cab, beside a
  vehicle, flying along or saving power), so the Parlament, the Rathaus and the Hofburg wear their real roofs; the
  walls keep their stone, a little warmer toward the looks' plaster. That warmth matters at the roofs' edges: a pixel
  mixed from roof and wall in the smoothed edges has red and blue apart, so the pass draws it as a dark eave (as on
  its houses) instead of reading it as a roof far higher and painting it with the photo of somewhere else (with the
  neutral stone these edges were dotted red and green). Miniatur's pass already did that; Realistisch's pass does it
  now too (it had no eave, and its houses' lids get the same dark rim where they meet a wall). While the pass does not
  run (Miniatur under zoom 13.6, Realistisch saving power, in a cab, beside a vehicle or flying along), the roofs have
  their own colours. The layer sits under the look's roof pass and its lens (`beforeId`, checked as the style changes), and
  back before the vehicles in the game look.
- **Realistisch's hour**: the colours darken and turn a little blue toward the night as its houses do (`lit`).
- **From straight above** (tilt 8 degrees or less) the photo looks show the photo, which has the real roofs; the
  models are not drawn there. The blocks they stand in for stay hidden (the photo lies under them, and switching the
  houses' filter at every tilt would make the map work through every tile again). A tap on the building still opens
  its card.
- **The land's height** (Realistisch flying along): the model is lifted by `queryTerrainElevation` at its anchor,
  as the aircraft are (`flyLift`). Not checked on screen: no flight along low over the Ring was rendered.

A new landmark (Stephansdom, Riesenrad, Karlskirche, the Landtage in the Landeshauptstädte) is one more function and
one more entry in `LANDMARKS` in `scripts/landmark_models.py`: the layer and the map need nothing new.

## On a phone's budget (2026-12-08)

Measured on a phone's screen (390x844 at three device pixels, headless Chromium on this computer's graphics card),
the map redrawn 60 times in a row per view, draw calls and triangles per frame for the whole page, before the
landmarks (main of 2026-12-08 morning) and with them, in each look by day. Per view: draw calls and triangles
before, then with the landmarks.

| View | Game look | Miniatur | Realistisch |
| --- | --- | --- | --- |
| Parlament, zoom 16.7, tilted | 268 / 274 calls, 63,906 / 67,981 triangles | 223 / 229, 79,383 / 61,058 | 337 / 343, 96,373 / 78,048 |
| Parlament's portico, zoom 18 | 266 / 267, 19,664 / 35,277 | 201 / 201, 13,441 / 25,932 | 334 / 331, 38,577 / 41,790 |
| Hofburg, zoom 16.2 | 483 / 491, 128,282 / 146,533 | 324 / 332, 118,500 / 125,107 | 462 / 470, 157,657 / 164,264 |
| The Ring, zoom 14.5 | 263 / 266, 691,754 / 635,707 | 181 / 181, 905,652 / 780,050 | 214 / 214, 903,326 / 777,724 |

- The models cost 3 to 8 draw calls (one per mesh in view: far, near or the stand-ins) and up to about 18,000
  triangles close up (the portico's columns and the statues from zoom 16); where they replace many blocks and lids
  (the photo looks, the Ring far out) the frame has fewer triangles than before.
- Standing still the map draws no more than before (1 frame in 6 s in every view, with and without them): the
  layer asks for no frames of its own, the tiles' scan for houses under a model runs once per new view, and its
  filter change does not start a loop of frames.
- The Hofburg's view was already over the 400 calls the vehicles' views may use (483 before); the landmarks add 8.
  The time per frame could not be told apart here (16.5 to 16.7 ms, the screen's pace in both).
- `scripts/perf_check.mjs` (`VIEWS=idle,home,vehicles SUN=38,150`, each look by `SETTINGS`), before and with: all
  within their budget in every look; idle 0.2 frames a second in both; the vehicles view (Stephansplatz, zoom 16.2,
  tilted, the Hofburg in view) 372 / 374 calls and 109,293 / 113,716 triangles in the game look, 261 / 263 and
  120,611 / 122,057 in Miniatur, 356 / 358 and 147,301 / 148,747 in Realistisch, 30 frames a second throughout.

## Austria and the world (2026-12-12)

The layer is no longer Wien's alone. A second, slim index, `site/data/landmarks/index.json` (4.5 KB: a line per
landmark with its name, anchor, box and height), is asked for at the first city zoom anywhere; Wien's own index joins
it once the map is over Wien. A model's file, `site/data/landmarks/<id>.bin`, is fetched only when its box comes
into view from zoom 13, and its header carries what the index leaves out (`meta`: the footprint, the colours, the
windows). 24 models, 1.06 MB in all, none of it loaded up front:

| Landmark | id | Anchor (lat, lon) | Corners | Triangles close up | File |
| --- | --- | --- | --- | --- | --- |
| Donauturm | `donauturm` | 48.24025, 16.41006 | 3,284 | 4,260 | 52.0 KB |
| Wiener Riesenrad | `riesenrad` | 48.21665, 16.39589 | 4,978 | 8,316 | 88.2 KB |
| Schloss Schönbrunn | `schoenbrunn` | 48.18499, 16.31233 | 4,043 | 5,564 | 17.6 KB |
| Gloriette | `gloriette` | 48.17827, 16.30872 | 11,796 | 14,616 | 23.6 KB |
| Oberes Belvedere | `belvedere` | 48.19154, 16.38090 | 2,894 | 4,072 | 20.7 KB |
| Wiener Staatsoper | `staatsoper` | 48.20327, 16.36921 | 3,642 | 4,557 | 28.6 KB |
| Kunsthistorisches Museum | `khm` | 48.20374, 16.36178 | 3,531 | 5,066 | 16.5 KB |
| Grazer Uhrturm | `uhrturm` | 47.07354, 15.43773 | 1,033 | 1,396 | 17.0 KB |
| Goldenes Dachl | `goldenes-dachl` | 47.26866, 11.39316 | 498 | 544 | 7.7 KB |
| Festung Hohensalzburg | `hohensalzburg` | 47.79521, 13.04787 | 4,315 | 4,852 | 42.2 KB |
| Ars Electronica Center | `aec` | 48.30995, 14.28474 | 722 | 1,094 | 12.6 KB |
| Tour Eiffel | `eiffel` | 48.85826, 2.29450 | 5,839 | 6,100 | 85.7 KB |
| Brandenburger Tor | `brandenburger-tor` | 52.51627, 13.37770 | 1,379 | 1,646 | 21.4 KB |
| Berliner Fernsehturm | `fernsehturm` | 52.52082, 13.40942 | 3,078 | 3,752 | 47.2 KB |
| Elizabeth Tower (Big Ben) | `big-ben` | 51.50070, -0.12457 | 1,442 | 1,382 | 20.6 KB |
| Tower Bridge | `tower-bridge` | 51.50554, -0.07534 | 4,820 | 5,778 | 72.1 KB |
| Colosseo | `colosseum` | 41.89026, 12.49237 | 6,375 | 6,387 | 89.7 KB |
| Sagrada Família | `sagrada-familia` | 41.40350, 2.17428 | 5,307 | 6,706 | 82.8 KB |
| Empire State Building | `empire-state` | 40.74844, -73.98566 | 2,129 | 2,852 | 34.1 KB |
| Statue of Liberty | `statue-of-liberty` | 40.68924, -74.04454 | 1,161 | 1,361 | 18.0 KB |
| Golden Gate Bridge | `golden-gate` | 37.81976, -122.47855 | 5,651 | 6,008 | 79.9 KB |
| Sydney Opera House | `sydney-opera` | -33.85712, 151.21516 | 1,500 | 2,261 | 26.3 KB |
| Tokyo Tower | `tokyo-tower` | 35.65859, 139.74545 | 5,236 | 5,342 | 73.2 KB |
| Petronas Towers | `petronas` | 3.15792, 101.71179 | 5,578 | 5,726 | 81.1 KB |

- **How they are made:** `scripts/fetch_landmarks_world.py` reads the buildings, parts, towers and bridge supports
  around each site from OpenStreetMap into `data/landmarks/world.osm.json` (not in the repository).
  `scripts/landmarks_world.py` (the frame, the shared shapes, the writing) with `scripts/landmark_world_at.py`,
  `landmark_world_eu.py` and `landmark_world_ov.py` (one function per landmark) builds each model in metres around its
  anchor exactly as the layer draws it (Web Mercator's scale at the anchor's latitude). The anchor, the heading and
  the outline come from OpenStreetMap; heights, spans and counts from published dimensions (below). Each build prints
  how its model lies on the outline ("edges within 0.0 m" where the walls are the outline's own).
- **The houses under a model:** the world's models carry no list of tile ids, so the layer finds the tiles' houses
  under them by shape: a house whose middle lies in the model's footprint, or (a footprint with notches, a star, a
  church with its cloister) most of whose corners do. It looks again when more tiles have come in. Where the tiles
  draw several buildings as one house (the two museums on Maria-Theresien-Platz with the Kunsthistorisches Museum
  among them), that house is hidden and its other parts are drawn again as the plain blocks they were
  (`landmarks-rest`, painted as the tiles' houses are in every look).
- **In the looks:** as Wien's four. The roofs of Schönbrunn, the Staatsoper and the Kunsthistorisches Museum wear
  the aerial photo in Miniatur and Realistisch (`key`); all others keep their own roofs (a spire, a shell or a
  lattice is no roof to lay a photo on). In Vektor the models lean toward its dark green (`tone`). Abroad Miniatur
  and Realistisch step back to the game look close up, where no sharp photos are: there the models are drawn as in
  the game look.
- **Level of detail:** towers and bridges are seen from zoom 14: their silhouette is in the far mesh. A lattice
  (the Eiffel Tower, the Donauturm's mast) has its rafters there, its crossed braces only from zoom 16, and flat faces
  standing in for them further out.
- **Golden Gate Bridge:** the map is flat and draws the road on the water, so the deck is set down to that road
  (14 m in the model, 67 m in the world) and the towers keep the 160 m they rise above the deck. Its file uses
  1/16 m corners (the bridge is 2.7 km long; 1/32 m reaches 1 km from the anchor).
- **Riesenrad:** the wheel stands still (the layer asks for no frames of its own, and the cabins would have to stay
  upright as the wheel turns).
- **Checked** with `scripts/landmark_shots.sh` (the local server and the sandboxed browser, software rendering):
  every model in the game look, in Pergament and in Realistisch (drawn as Realistisch in Austria, as the game look
  abroad), a sample in Miniatur, Aufbau, Kartentisch, Vektor and Pixel and Realistisch at night; no console or WebGL
  error, and no house of the tiles left under a model except the two that belong there (the pavilion around the
  Fernsehturm's foot, the mall around the Petronas Towers). The script reports such houses for every view.

### What is still rough there

- Schönbrunn, the Belvedere, the Staatsoper and the Kunsthistorisches Museum are OpenStreetMap's parts with their
  heights and roof shapes plus what was added by hand (stairs, loggia, corner pavilions, dome lantern, attic figures);
  the facades are the layer's window pattern, not the real axes. Hohensalzburg's buildings have assumed heights
  (OpenStreetMap states two), and it stands on the flat map, not on its hill.
- The Sydney Opera House's shells are pointed vaults placed by hand on the podium's outline, not the spherical
  sections of the real roof. The Sagrada Família's nave and apse are simplified; the towers' places along the two
  transept fronts are estimated, their heights published.
- The Empire State Building's setbacks are tiers at the published floors with estimated plan sizes. The Ars
  Electronica Center has no published dimensions here: a glass shell of 27 m over OpenStreetMap's parts.
- The Goldenes Dachl (8 KB) and the Ars Electronica Center (13 KB) are smaller than the others: there is not
  more to them.

## File format

`<id>.bin`: `TML1`, the length of a JSON header, the header, then the arrays it points to. Corners are int16 east,
north and up in 1/32 m (the shapes drawn many times in 1/256 m) plus a material byte; triangles are uint16 or uint32
indices. Meshes `far` (always), `near` (close up) and `lo` (further out only); `protos` with `inst` (proto, east,
north, up, heading, scale per copy) for the columns, statues, chariot groups, horse tamers and flags, copied into the
close-up mesh once in the browser. No normals: faces are lit flat. `q` (corners per metre, 32) and `qp` are in the
header: a long model sets a coarser `q`. The world's files add `meta` to the header: `cut` (the footprint's rings),
`pal` (16 colours), `win` (the windows), `key` (roofs may wear the photo) and `tap` (more ground a tap may land on).

| Model | File | Triangles (far / close up) |
| --- | --- | --- |
| Parlament | 63 KB | 2,800 / 18,700 |
| Rathaus | 39 KB | 1,750 / 3,400 |
| Hofburg | 88 KB | 7,400 |
| Bundeskanzleramt | 4 KB | 340 |

## Sources and licences

No commercial or unlicensed 3D model, no photogrammetry (no Google or Apple 3D tiles, no Sketchfab model) is used.

- **Stadt Wien, Baukörpermodell** (data.wien.gv.at, CC BY 4.0, "Datenquelle: Stadt Wien - data.wien.gv.at"): the
  Parlament's walls and their heights part by part, including the places of the portico's columns, the corner groups
  on the chamber blocks and the oval of the Nationalrat's glass roof; the Hofburg's heights where OpenStreetMap has
  none; the Rathaus's eaves. Already credited in the map's sources line.
- **OpenStreetMap** (ODbL, © OpenStreetMap contributors): outlines and courtyards, building parts with heights and
  roof shapes (the Rathaus's tower stages and side towers, the Hofburg's wings and domes, the Bundeskanzleramt's
  mansard roof and its colour), the Parlament's ramps, podium, fountain basin, the Athene statue, the four horse tamers
  and the two flagpoles, the Rathausmann. Already credited in the map's sources line.
- **Published facts** (Parlament: parlament.gv.at and the Wikipedia articles on the building; Rathaus: wien.gv.at and
  Wikipedia), used for what the data does not carry: the eight Corinthian columns of the portico and the four behind
  them, the pediments, the Säulenhalle's glass roof (41 x 25 m), the ramp about 4 m high, the four bronze horse tamers
  at its foot and the eight seated historians on it, the Pallas Athene fountain (Athene about 4 m, facing the Ring,
  four river figures, the two flags beside it), the bronze chariot groups with Nike on the chamber blocks' corners, the
  76 marble statues on the attic (here one about every 4.6 m along the wings' outer edges, 76 in all, not at their real places), the three flags on the gables; the
  Rathaus's 98 m tower with the 3.4 m Rathausmann and its standard, the Gothic pinnacles and pointed windows.
- **Austria and the world:** OpenStreetMap (ODbL) for every outline, anchor and heading, the parts' heights and roof
  shapes where it has them (Schönbrunn, Belvedere, Staatsoper, Kunsthistorisches Museum, Uhrturm), the Riesenrad's
  plane, the towers' places of Tower Bridge, the Golden Gate Bridge, the Petronas Towers and the Sagrada Família.
  Published dimensions from the operators' pages and the encyclopedia articles on each: Donauturm (252 m, terrace at
  150 m, floors at 160 and 170 m), Riesenrad (64.75 m, wheel 60.96 m, 30 fields, 15 cabins, axle 10.78 m), Gloriette
  (84.3 x 14.6 m, 25.95 m), Uhrturm (28 m, dials over 5 m), Goldenes Dachl (2,657 gilded shingles), Eiffel Tower
  (330 m; platforms at 57.6, 115.7 and 276.1 m; base 125 m), Brandenburger Tor (26 m, 11 m deep, passages 5.65 and
  3.8 m, columns 15 m), Fernsehturm (368 m, sphere 32 m, shaft 250 m), Elizabeth Tower (96 m, 12 m square, dials 7 m
  at 55 m), Tower Bridge (towers 65 m, 61 m between the piers, walkways 44 m, side spans 82 m, deck 8.6 m), Colosseum
  (189 x 156 m, 48.5 m, 80 arches a storey, arena 87 x 55 m), Sagrada Família (towers 98.4 to 112 m, 135 m, 138 m,
  172.5 m; nave 45 m), Empire State Building (381 m roof, 443.2 m tip, 86th floor at 320 m), Statue of Liberty (93 m,
  figure 46 m, pedestal 47 m), Golden Gate Bridge (main span 1,280 m, side spans 343 m, towers 227 m, deck 67 m and
  27 m wide), Sydney Opera House (183 x 120 m, 67 m), Tokyo Tower (332.9 m, decks at 150 and 250 m), Petronas Towers
  (451.9 m, 88 floors, skybridge 58.4 m at 170 m, pinnacle 73.5 m).
- Where they are credited: the map's "Sources" panel (`site/sources.mjs`: Stadt Wien's entry, shown on Wien's page
  where the models are drawn, and OpenStreetMap's, always), the sources line in the footer, the README.
- The Stadt Wien LoD2 roof model (Dachmodell) would give real roof shapes but is only offered per tile through the
  city's map viewer, without a stable download address; it is not used.

## What is still rough

- The Parlament's roofs over the wings are flat (the building model knows no roof shapes); the attic's statues,
  the chariot groups and the horse tamers are simple figures built from boxes; the pediments carry no reliefs.
- The ramps follow OpenStreetMap's footways as their middle line with an assumed width of 8.4 m.
- The Hofburg is its OpenStreetMap parts with hipped roofs where no shape is given; the Neue Burg's colonnade, the
  Michaelertor's sculptures and the courtyards' facades are not modelled, only windows painted on the walls.
- The windows are a regular pattern per building (bay, width, rows), not the real openings.
- Better: Stadt Wien's LoD2 roofs (Dachmodell) for the Hofburg and the Parlament, the real window axes from the
  facades' elevations, and figures shaped by hand for the sculpture.
