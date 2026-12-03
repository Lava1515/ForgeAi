"""claude-pro · claude-fable-5-2 · 2026-11-20: job mwns1inh-0cdbd0 replaced Australia's kit material and the map went flat.
Trimmed 2026-12-03 (claude-pro · claude-sonnet-5-5): the pipeline's shotcheck that reported this is gone; an author can still call
maps.replaced_country_materials() as a self check."""
import types

from blender_worker.codebuilt import maps


def _country(name):
    return types.SimpleNamespace(data=types.SimpleNamespace(materials=[types.SimpleNamespace(name=name)]))


def test_replaced_country_material_is_reported(monkeypatch):
    wm = types.SimpleNamespace(objs={"AUS": _country("map_AUS"), "NZL": _country("map_NZL")}, _kit_top={"AUS": "map_AUS", "NZL": "map_NZL"})
    monkeypatch.setattr(maps, "_BUILT", [wm])
    assert maps.replaced_country_materials() == []
    wm.objs["AUS"].data.materials[:] = [types.SimpleNamespace(name="aus")]     # what the Dingo Fence build did
    assert maps.replaced_country_materials() == ["AUS"]
    wm.objs["NZL"].data = None      # a removed object is skipped, never an error
    assert maps.replaced_country_materials() == ["AUS"]
