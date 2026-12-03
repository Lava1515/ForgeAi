"""Blender helper kit for hand-built shorts (the forge-short skill).

Live parts: `library` (real CC0 models, skies and people from the git-ignored `assets/` folder; see the skill's
instructions) and the map kit (`maps`, `sets/world_map`, `sets/globe`, `mapdata/`, with the helpers they import:
`materials`, `meshes`, `geometry`, `mathx`, `stage`, `paths`). Everything else the old automatic pipeline needed was
removed on 2026-12-03.

Pure-Python parts (`mathx`, `geometry`, `paths`, `library`'s catalog functions, the data side of `maps`) import
without Blender; the rest runs only inside Blender. Every path argument must be absolute.
"""
