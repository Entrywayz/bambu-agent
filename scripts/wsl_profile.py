"""Run inside WSL. Modify only [wsl2] memory/swap in the Windows user's file."""
import os
import re
import shutil
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path


def updated(text, memory=24, swap=50):
    lines = text.splitlines()
    sections = [i for i, line in enumerate(lines) if line.strip().lower() == "[wsl2]"]
    if len(sections) > 1:
        raise ValueError("Multiple [wsl2] sections. Resolve duplicates before setup.")
    if not sections:
        if lines:
            lines.append("")
        sections.append(len(lines))
        lines.append("[wsl2]")
    start = sections[0] + 1
    end = next((i for i in range(start, len(lines)) if lines[i].lstrip().startswith("[")), len(lines))
    block = lines[start:end]
    for key, value in (("memory", f"{memory}GB"), ("swap", f"{swap}GB")):
        matches = [i for i, line in enumerate(block) if re.match(rf"^\s*{key}\s*=", line, re.I)]
        if len(matches) > 1:
            raise ValueError(f"Duplicate {key} in [wsl2]")
        if matches:
            i = matches[0]
            block[i] = re.sub(r"(?i)(=\s*)[^\s#;]+", rf"\g<1>{value}", block[i], count=1)
            if not re.match(rf"^\s*{key}\s*=\s*{value}\s*([#;].*)?$", block[i], re.I):
                raise ValueError(f"Unexpected value for {key}")
        else:
            block.append(f"{key}={value}")
    swap_path = None
    for line in block:
        if re.match(r"^\s*swapfile\s*=", line, re.I):
            swap_path = line.split("=", 1)[1].strip().strip('"').replace("\\\\", "\\")
    return "\r\n".join(lines[:start] + block + lines[end:]) + "\r\n", swap_path


def configure(path, temp_dir, memory=24, swap=50):
    old = path.read_bytes() if path.exists() else b""
    new, custom = updated(old.decode("utf-8-sig"), memory, swap)
    if new.splitlines() == old.decode("utf-8-sig").splitlines():
        return False
    if custom:
        temp_dir = Path(subprocess.check_output(["wslpath", "-u", custom], text=True).strip()).parent
    if shutil.disk_usage(temp_dir).free < (swap + 10) * 1024**3:
        raise RuntimeError(f"Need {swap + 10} GiB free for swap and reserve on {temp_dir}")
    if path.exists():
        backup = path.with_suffix(".backup-" + datetime.now().strftime("%Y%m%d-%H%M%S-%f"))
        shutil.copyfile(path, backup)
        print("Backup:", backup)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(new.encode("utf-8"))
    os.replace(tmp.name, path)
    return True


if __name__ == "__main__":
    from app.hardware import read
    settings = read("data")
    changed = configure(Path(os.environ["PANEL_WSL_CONFIG"]), Path(os.environ["PANEL_SWAP_DIR"]),
                        settings["memory"], settings["swap"])
    if changed:
        print("WSL2 configured. Save your work, restart Windows, then run start-5060-ti.bat again.")
        raise SystemExit(10)
    print("WSL2 profile ready.")
