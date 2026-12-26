#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/.pixi/bin:$PATH"
cd "${FLITO_DIR:-$HOME/ml-flito}"
# Apple's CLI binds all interfaces. Restrict the demo to the local machine.
exec pixi run --as-is -e infer python -c '
import runpy, sys, uvicorn
from functools import wraps
original = uvicorn.run
@wraps(original)
def local(*args, **kwargs):
    kwargs["host"] = "127.0.0.1"
    return original(*args, **kwargs)
uvicorn.run = local
sys.argv.pop(0)
runpy.run_path(sys.argv[0], run_name="__main__")
' demos/flito/fastapi_flito_demo.py --no_sdf_mesh_warmup --port "${FLITO_PORT:-8001}" --checkpoint_url "${FLITO_CHECKPOINT:-flito_1step}"
