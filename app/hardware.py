"""Shared profile format for FastAPI, WSL setup and the GPU worker (stdlib only)."""
import json
from pathlib import Path

DEFAULTS = dict(memory=24, swap=50, jobs=1, steps=50, resolution=384, chunks=4000)
LIMITS = dict(memory=(8, 28), swap=(0, 100), jobs=(1, 4), steps=(10, 80),
              resolution=(128, 512), chunks=(1000, 12000))


def validate(values):
    if not isinstance(values, dict) or set(values) != set(DEFAULTS):
        raise ValueError("Неверный набор параметров профиля")
    for key, (low, high) in LIMITS.items():
        value = values[key]
        if type(value) is not int or not low <= value <= high:
            raise ValueError(f"{key} — целое число от {low} до {high}")
    if values["resolution"] not in (128, 256, 384, 512):
        raise ValueError("Выберите разрешение из списка")
    return values


def read(directory):
    path = Path(directory) / "hardware.json"
    if not path.exists():
        return DEFAULTS.copy()
    return validate(json.loads(path.read_text(encoding="utf-8")))


def save(directory, values):
    data = validate(values)
    directory.mkdir(exist_ok=True, parents=True)
    tmp = directory / "hardware.tmp"
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(directory / "hardware.json")
    return data


if __name__ == "__main__":
    print(read("data")["jobs"])
