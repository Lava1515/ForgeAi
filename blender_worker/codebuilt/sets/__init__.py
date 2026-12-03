"""Scenery sets of the map kit: `world_map` (flat map of real country shapes, see `maps.py` and the skill
codebuilt-maps) and `globe` (real Earth globe in space). Each module exposes `build(origin=(0, 0, 0), ...)`, which builds
the set in its own collection and returns a handles dict (`collection`, `origin`, `subject`, `lights`, plus its own).
Every path argument elsewhere in this package must be absolute.
"""
