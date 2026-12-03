# Map-kit sets

Two scenery sets are left; every other set belonged to the removed automatic pipeline (2026-12-03). Each module has
`build(origin=(0, 0, 0), ...)`, builds the set centred on `origin` in its own collection, and returns a handles dict:
`collection`, `origin`, `subject` (world point the set is about), `lights`, plus its own handles.

| Set | One line |
|---|---|
| `globe` | Spinning real Earth globe in space with clouds, equator ring, thin atmosphere and a star field. |
| `world_map` | Flat world map of real country shapes: highlight, lift, label, true-size moves and camera flights between countries. Kit: `../maps.py` and the skill `codebuilt-maps`; data in `../mapdata/` (Natural Earth, public domain). |

`common.py` holds the shared builder and the earth material both sets use.
