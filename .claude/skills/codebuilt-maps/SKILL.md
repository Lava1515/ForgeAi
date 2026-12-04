---
name: codebuilt-maps
description: How to use the map kit (real country shapes, highlight, true-size moves, labels, camera flights) in a hand-built short whose topic is about where a place is, how big it is or how it borders another. Loaded by the forge-short skill on its maps route.
---

# Maps

Optional kit of the forge-short skill (route "maps"). Use it only when the narration is about countries or regions as shapes on a map: where something is, how big it is next to another, a country moved onto another place, a border or shape explained. A topic that only mentions a country in passing does not need it. If it does not fit, ignore this text. The brief and your own direction win over it.

Avoid current wars and disputed borders. The shapes are Natural Earth's default boundaries, not anyone's official line. `Country.disputed` is true where Natural Earth marks a place Disputed or Indeterminate (for example Kosovo, Western Sahara, Palestine, Israel, Falkland Is., Siachen Glacier, Antarctica) and for Taiwan, Somaliland and N. Cyprus: do not feature, highlight or compare them. Never claim a border is right or final; say what the picture shows.

> 2026-12-04: this skill is the map kit's manual. What video to make with it is in `.claude/skills/forge-short/maps.md`
> (one odd thing on the map, shown on a physical map in a small lit place). Where the two differ, `maps.md` wins: in
> particular the odd thing is in frame 0, and the world view gets at most one second, later.

## Where the kit is

The kit lives in the repository, `C:/code/ForgeAi/blender_worker/codebuilt/`. A forge-short job does not copy it: the
build script puts the repository on the path, exactly as `example-bees/build_and_render.py` does for `library`, and imports it.
Read the kit's files from there; change nothing in them.

```python
import sys; sys.path.insert(0, "C:/code/ForgeAi")
import bpy
from blender_worker.codebuilt import maps, stage
from blender_worker.codebuilt.sets import world_map

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = stage.reset_scene()
stage.setup_render(scene, scale=100, samples=16, background=(0.02, 0.05, 0.1))   # EEVEE, Standard view transform
cam = stage.Camera(scene)                                                       # cam.set(pos, target, lens, ...) re-aims it
h = world_map.build(origin=(0, 0, 0), detail="50m", palette="muted")            # a ready, lit map place, like any set
wm = h['map']        # maps.WorldMap; h['countries'] = {ISO code: mesh object}; h['sea']; h['collection']; h['lights']
```

`wm.view(...)` returns `(pos, target, lens)`. You can pass it to `cam.set(*pose)`, or aim your own camera from the same three
numbers. The kit needs only the files under `blender_worker/codebuilt/` (`maps`, `stage`, `materials`, `meshes`, `geometry`, `mathx`,
`paths`, `sets/world_map`, `sets/globe`, `sets/common`, `mapdata/`). `blender_worker/codebuilt/mapdata/proof_scenes.py` is a
working example: it imports the kit this way and renders one highlighted country (run it with Blender 5.2 in background mode, its
header says how).

Default: `projection="equirectangular", relief=True`, with real bundled Natural Earth hillshading on country faces. UVs use world longitude/latitude, independent of sea margin and object origin. The sea is dark blue-black with bathymetric detail. Bright highlights retain hillshading. `wm.highlight(...)` returns a fill handle; call `hit["fill"].pose(t)` per frame to animate the fill, and use `wm.highlight_group(keys, label=...)` to highlight several countries together. Missing raster raises; no noise fallback. Equal Earth and Mercator require `relief=False`; equirectangular distorts areas so do not infer area from its apparent size. A regional `bbox` adds one box-width of country context on every side and clips the sea to that padded crop. Its relief boost scales down for close crops.

`world_map.build` returns the usual set handles (`collection`, `origin`, `subject`, `lights`) plus the map. Link your extra objects into `h['collection']`. Options: `detail` "110m" (177 countries, fast, coarse coasts) or "50m" (242 countries, includes small ones such as Singapore, Malta, Monaco; builds in about one second; use it whenever the camera comes close or a small country matters), `projection` "equal_earth" (requires relief=False; areas are honest), "equirectangular" or "mercator", `palette` "relief" (default, bright fills with real hillshading), "continents" (colourful), "muted" (calm blue-grey: use it when one country must pop) or "flat", `highlight` (a country to colour and lift at once), `only=[...]` or `bbox=(lon0, lat0, lon1, lat1)` to build a region only, `hide=("ATA",)` (Antarctica is hidden by default), `scale` (world units per earth radius, default 4: equirectangular world is 25.13 wide, 1 km = 0.00063 units), `thickness`, `sides=False`.

The map lies in the XY plane, north is +Y, the camera sits on the south side. Countries are keyed by ISO alpha-3 ("BRA"), alpha-2 ("BR"), English name ("Brazil") or an alias ("USA", "UK"). `maps.load("50m").find(key)` gives a `Country` (`name`, `iso`, `area_km2`, `continent`, `pop`, `disputed`, `centroid`). An unknown name raises with suggestions.

The 1080x1920 frame is tall and the world is wide: the whole world fills the frame width but only a band across the middle. Use the world view for the first second (where on Earth), then go to a region or a country. Do not leave a world view on screen for long.

## Recipes

For close-ups, choose the camera first, then set the border and add the highlight. The automatic lift is about 2% of the country's width and is recomputed when `set_border` changes it. Keep neighboring countries in the bbox context; do not pass `highlight=` to `build` for a close-up because that happens before the close-up border is chosen.

```python
pose = wm.view("GRC", tilt=64, margin=1.9, up=-0.05)
span = maps.view_span(pose)
wm.set_border(0.002 * span)
hit = wm.highlight("GRC", color=(1.0, 0.55, 0.08), glow=0.6, marker_below_km=0)
cam.set(*pose)
```

This is the shot `mapdata/proof_scenes.py` renders. A forge-short job draws names and numbers afterwards (see the last section), so this recipe has no `label`.

World-view colour and lift (a small one also gets a marker ring and pin automatically):

```python
hit = wm.highlight("BRA", color=(1.0, 0.55, 0.08), lift=0.25)    # hit['obj'], hit['marker']
wm.set_color("ARG", (0.3, 0.8, 0.5)); wm.set_lift("ARG", 0.1)     # absolute: call per frame to animate (lift 0 -> 0.4)
wm.restyle("muted")                                              # repaint everything
```

Camera. `wm.view(key_or_(lon, lat), tilt=72, azimuth=0, lens=35, margin=1.3, min_span=1.5, up=0)` returns `(pos, target, lens)` that frames a country or point in the vertical frame (tilt 90 is straight down; 60 to 75 reads as a table-top map; azimuth 20 to 40 gives a side look). `wm.world_view()` fits the whole map. `maps.fly(pose_a, pose_b, t)` blends two poses with smoothstep and a pull-back arc: `cam.set(*maps.fly(wm.world_view(), wm.view("BRA"), t))`. Use `up=-1` to place the subject higher in the frame (negative moves the target south, so the subject rises). Aim only through `cam.set`.

Labels (3D plates; forge-short does not use them, see the last section, but the placement rules hold for your overlay labels). `wm.label("BRAZIL", at_key_or_lonlat, span=maps.view_span(pose), tilt=62)`: flat white text on a dark plate, tilted toward the camera, 10 percent of the visible width tall (about 70 px in the frame). Always pass `span` from the pose of the shot the label is seen in; a label made for the world view is far too big up close. A label is an object: show it only in its shots (`obj.hide_render`, and its children). Keep labels out of the top 10 and bottom 20 percent of the frame. Place the label beside or below the subject, not on it; one or two labels per shot.

Borders are drawn as thin ribbons inside each outline. The default width suits the world view and is too thick in a close-up: after you choose the shot, call `wm.set_border(0.002 * maps.view_span(pose))` (about 0.0025 for a very close view).

Small countries and islands. `highlight` adds a pin and ring when the country is under 900 km wide on the map. In a close-up pass `marker_radius=0.05 to 0.12` (the default ring suits the world view and would swallow the screen). `wm.marker(key_or_lonlat, color, radius)` makes one on its own; `marker.ping(t)` pulses the ring (t 0 to 1 per pulse). Frame it with `wm.view("SGP", min_span=0.9, tilt=62)`, so the neighbours stay visible, and fly there from a region view.

True-size move (a country laid on another place at its real size):

```python
mv = wm.moving("COD", to="GRL")                 # to = country key or (lon, lat); optional parts="auto"|"main"|"all", rotation=degrees
mv.pose(t)                                       # t 0 = at home, 1 = arrived; smoothstep, rises by arc * sin(pi t); call per frame
```

The copy is rebuilt around the country's own centre in a Lambert azimuthal equal-area projection (area exact, shape error small) and set down at the target in the map plane at the map's scale (km / 6371 x scale). So its size is honest wherever it lands, even on a Mercator map where the real Greenland is drawn about 16 times too big by area: put `projection="mercator"` and move a country of similar true size onto Greenland to show it. On an Equal Earth map with relief=False every area is already honest, so a move shows overlap, not distortion. `parts="auto"` keeps the mainland and large near islands (France without French Guiana, USA with Alaska but no Hawaii). Say which in the narration when it matters. Facts for the script: `maps.facts("BRA", "RUS")` returns names, areas rounded to two significant figures and the ratio. The shapes are generalised, so areas are about 5 to 10 percent off: say "about", never quote them to the kilometre, and check any figure you use against the facts call.

Dim the rest when one country is the story: use `palette="muted", relief=True` and `highlight` or `set_color` on the subject. Both palettes retain geographic hillshading. A calm map with one bright country is clearer than a rainbow.

## Look and light

`world_map.build` adds a sun and a fill light; set the world colour yourself (`stage.setup_render(..., background=(0.02, 0.05, 0.1))`, a dark blue). Standard view transform, exposure 0. Highlights preserve the relief shading and use a restrained default emission. forge-short renders with EEVEE: the muted palette with a highlight reads well there (checked 2026-12-03 on a Greece close-up, EEVEE, 16 samples, Standard). Text and markers are emissive. A world or region map is a table-top: never leave it unchanged for more than about 3 seconds.

The `globe` set uses the bundled Natural Earth relief raster by default, with its default sun and space lighting. Its handles include `h["real_earth"]`, `h["face_lon"](lon)` to rotate a longitude toward the camera, and `h["lonlat"](lon, lat)` to place a marker on the globe (use `r=5.1` to float it above the radius-5 surface).

## One new thing per phrase

Land something new on the map with every spoken phrase: a country fill (`set_color`, `highlight`), a label, a route segment, a marker (`ping`), or a zoom to the next place (`maps.fly`). Drive each one from the measured time of the word that names it. A held camera on a map where fills and labels keep landing counts as change; a static shot of an unlabelled shape does not.

## Cost

One `WorldMap` is one mesh per country (about 250 objects at 50m, 90 000 faces with walls). Build it once per place, not per shot; per-frame calls are only `pose`, `set_lift`, `ping` and `cam.set`. `set_border` rewrites every ribbon: call it once per shot, not per frame.

## Licence

The shapes are Natural Earth, public domain, no credit required (licenses/register.json). Adding "Map data: Natural Earth" to the video description is optional and polite.

## Text on a forge-short map

forge-short draws all text afterwards with Pillow (`overlay.py`), so the scene carries no text at all: no letters, no numbers, no country names in 3D. Where this section differs from the text above, this section wins.

- Country names and place names are overlay labels, never 3D text. Do not use the map kit's `label` method or the `label` argument of `highlight` and `highlight_group`.
- Get the 3D point a label sticks to with `WorldMap.anchor_point(key)` (a country's centre, lifted as it is now) or `WorldMap.point(lon, lat, z)` for a free point. Project it to screen positions per frame with `world_to_camera_view` and save them to `anchors.json`, as the example's `build_and_render.py` does for its own points; `overlay.py` reads them.
- A running year or distance is the counter, drawn by the overlay. The big payoff number goes on its own word.
- The camera slows at each landmark, arrives before the word that names it and holds about one second after the label is fully on screen, so the label can be read before the camera leaves.
- Check the sea and land still read under the look you render with (look at the frames, as forge-short section 8 says).
- Surfaces are written for the shot: large patterns that read on a phone, no plain flat sea or ground where the viewer looks. Keep the subject clear of the place a label will sit.
- A place marker is smaller than the place it marks at the shot's zoom. A ring, pin or disc from `highlight` or `wm.marker` must not cover the lake, island or country it names: at a close-up, set `marker_radius` small enough that the place shows around the marker, or place a dot at its edge. The world-view default is wrong for every close-up and region shot.
- Never replace a country's material. `ob.data.materials.clear()` or `.append(...)` on a kit country (seen on the Dingo Fence video, 2026-11-19) throws away the relief and the fill controls, and the country renders as a flat slab. Colour a country with `wm.set_color(key, rgb)` or `wm.highlight(key, color=...)`. For two colours inside one country (north and south of a line), lay thin tinted patches a little above the map and keep the country's own material. `maps.replaced_country_materials()` returns the countries whose material was swapped; call it before you render.
- Land must read as land. Under AgX the default bright relief fill washes out to pale grey-white and reads as snow or ice (seen in the hypersaline proof, 2026-11-18). For a land-heavy shot use `palette="continents"` or a mid-tone land colour, keep the sea dark, and keep the highlight colour clearly apart from the land.
