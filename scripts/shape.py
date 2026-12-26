"""One shape-only job per process so CUDA memory is released at exit."""
import sys
from pathlib import Path

import torch
from PIL import Image, ImageOps
from rembg import remove
from hy3dshape import Hunyuan3DDiTFlowMatchingPipeline


def generate(job):
    from app.hardware import read
    profile = read(job.parents[1])
    image = ImageOps.exif_transpose(Image.open(job / "image")).convert("RGBA")
    image.thumbnail((1536, 1536))
    if image.getchannel("A").getextrema()[0] == 255:
        image = remove(image)
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        "tencent/Hunyuan3D-2.1", device="cpu", subfolder="hunyuan3d-dit-v2-1"
    )
    free, _ = torch.cuda.mem_get_info()
    if free >= 13 * 1024**3:
        pipe.to("cuda:0")
    else:
        pipe.components = {key: getattr(pipe, key) for key in ("conditioner", "model", "vae")}
        pipe.enable_model_cpu_offload()
        pipe.device = torch.device("cuda:0")
    with torch.inference_mode():
        mesh = pipe(image=image, num_inference_steps=profile["steps"], octree_resolution=profile["resolution"],
                    num_chunks=profile["chunks"], mc_algo="mc")[0]
    if mesh is None or mesh.is_empty:
        raise ValueError("No surface reconstructed")
    mesh.export(str(job / "mesh.glb"))


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
