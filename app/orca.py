"""OrcaSlicer BBL presets. Resolve inheritance and G-code includes before CLI use."""
import json
import os
from functools import lru_cache
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel

KINDS = ("machine", "process", "filament")


class Selection(BaseModel):
    machine: str
    process: str
    filament: str


def first(value):
    return next(iter(value), "") if isinstance(value, list) else value


def dimensions(profile):
    try:
        xy = [tuple(map(float, s.split("x"))) for s in profile["printable_area"]]
        x, y = zip(*xy)
        return [max(x) - min(x), max(y) - min(y), float(profile["printable_height"])]
    except (ValueError, KeyError, TypeError):
        return None


class Catalog:
    def __init__(self, base: Path, user: Path):
        self.raw = {}
        self.resolved = {}
        self.items = {k: [] for k in KINDS}
        self.skipped = 0
        for folder in (base, user):
            for path in sorted(folder.rglob("*.json")):
                kind = next((k for k in KINDS if k in path.relative_to(folder).parts), None)
                if not kind or path.is_symlink():
                    continue
                try:
                    data = json.loads(path.read_text(encoding="utf-8-sig"))
                    if not isinstance(data, dict) or data.get("type", kind) != kind:
                        continue
                    name = data.get("name") or path.stem
                    if not isinstance(name, str):
                        continue
                    self.raw[kind, name] = {**data, "name": name, "type": kind}
                except (OSError, ValueError):
                    self.skipped += 1
        for (kind, name), data in self.raw.items():
            if str(data.get("instantiation", "true")).lower() == "false":
                continue
            try:
                p = self.resolve(kind, name)
                item = {"name": name}
                if kind == "machine":
                    volume = dimensions(p)
                    if not volume or not p.get("printer_model") or not p.get("nozzle_diameter"):
                        continue
                    item.update(model=p["printer_model"], nozzle=first(p["nozzle_diameter"]),
                                volume=volume, standard=p.get("default_print_profile"),
                                material=first(p.get("default_filament_profile", [])),
                                base=self.system_name(name))
                else:
                    item["compatible"] = p.get("compatible_printers") or []
                    if kind == "filament":
                        item["material"] = first(p.get("filament_type", []))
                    else:
                        item["layer"] = p.get("layer_height")
                self.items[kind].append(item)
            except (KeyError, ValueError, TypeError):
                self.skipped += 1

    def system_name(self, name):
        data = self.raw["machine", name]
        while data.get("inherits") and data.get("from") != "system":
            data = self.raw["machine", data["inherits"]]
        return data["name"]

    def resolve(self, kind, name, chain=()):
        key = kind, name
        if key in chain or len(chain) > 40:
            raise ValueError("Invalid preset inheritance")
        if key in self.resolved:
            return self.resolved[key]
        raw = self.raw[key]
        result = {}
        parents = ([raw["inherits"]] if raw.get("inherits") else []) + raw.get("include", [])
        for parent in parents:
            result.update(self.resolve(kind, parent, chain + (key,)))
        result.update(raw)
        for field in ("inherits", "include", "post_process"):
            result.pop(field, None)
        self.resolved[key] = result
        return result

    def export(self, selection: Selection, directory: Path):
        selected = {}
        for kind in KINDS:
            name = getattr(selection, kind)
            item = next((p for p in self.items[kind] if p["name"] == name), None)
            if not item:
                raise HTTPException(422, f"Профиль OrcaSlicer не найден · {name}")
            selected[kind] = item
        machine = selected["machine"]
        for kind in ("process", "filament"):
            allowed = selected[kind]["compatible"]
            if allowed and not any(m in allowed for m in (machine["name"], machine["base"])):
                raise HTTPException(422, "Профили несовместимы с выбранным принтером и соплом")
        for kind in KINDS:
            data = self.resolve(kind, selected[kind]["name"])
            (directory / f"{kind}.json").write_text(json.dumps(data), encoding="utf-8")
        return selected["filament"]["material"]


@lru_cache(maxsize=1)
def catalog():
    return Catalog(Path(os.getenv("ORCA_PROFILES", "/opt/orca-bbl")), Path("/opt/orca-user"))
