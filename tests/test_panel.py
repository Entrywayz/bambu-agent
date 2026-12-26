import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

from app import config, flito, generation, main, slicing


class PanelTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.enterContext(patch.object(config, "DATA_DIR", self.root))
        self.enterContext(patch.object(config, "FLITO_URL", "http://demo"))
    def mock_http(self, handler):
        client = httpx.AsyncClient(base_url="http://demo", transport=httpx.MockTransport(handler))
        self.enterContext(patch.object(httpx, "AsyncClient", return_value=client))

    async def test_flito_offline(self):
        self.mock_http(lambda req: httpx.Response(503))
        self.assertFalse((await main.flito_info())["available"])

    async def test_mesh(self):
        self.mock_http(lambda req: httpx.Response(200, text=(
            'data: {"type":"progress"}\n\ndata: {"type":"complete","glb_filename":"a.glb"}\n'
        )))
        self.assertEqual((await flito.mesh("id", "a"))["url"], "/api/flito/assets/a.glb")

    async def test_plates(self):
        source = self.root / "test.3mf"
        with zipfile.ZipFile(source, "w") as archive:
            archive.writestr("Metadata/plate_1.gcode", "G1")
        self.assertEqual((await slicing.prepare(source)).read_text(), "G1")
        with zipfile.ZipFile(source, "a") as archive:
            archive.writestr("Metadata/plate_2.gcode", "G2")
        with self.assertRaises(HTTPException):
            await slicing.prepare(source)

    async def test_stl_requires_profiles(self):
        with self.assertRaises(HTTPException) as ctx:
            await slicing.prepare(self.root / "part.stl")
        self.assertEqual(ctx.exception.status_code, 409)

    async def test_orca_output(self):
        profiles = self.root / "orca"
        profiles.mkdir()
        for name in ("machine", "process", "filament"):
            (profiles / f"{name}.json").write_text("{}")
        async def run(*cmd, **kwargs):
            self.assertIn("/opt/orca/AppRun", cmd)
            self.assertIn("--load-filaments", cmd)
            with zipfile.ZipFile(cmd[cmd.index("--export-3mf") + 1], "w") as archive:
                archive.writestr("Metadata/plate_1.gcode", "G1")
            return AsyncMock(returncode=0, communicate=AsyncMock(return_value=(None, b"")))
        with patch("asyncio.create_subprocess_exec", run):
            self.assertEqual((await slicing.prepare(self.root / "part.stl")).read_text(), "G1")

    async def test_generation_disabled(self):
        with patch.dict("os.environ", {"ENABLE_3D": "0"}):
            with self.assertRaises(HTTPException) as ctx:
                await generation.request("final", b"picture")
            self.assertEqual(ctx.exception.status_code, 503)
            self.assertFalse((self.root / "generation").exists())

    async def test_generation_queue(self):
        async def mock_worker(_):
            job = next((self.root / "generation").glob("job-*"))
            self.assertTrue((job / "final").exists())
            self.assertEqual((job / "image").read_bytes(), b"picture")
            (job / "mesh.glb").write_bytes(b"test mesh")
            (job / "done").touch()
        with patch.dict("os.environ", {"ENABLE_3D": "1"}), patch("asyncio.sleep", mock_worker):
            self.assertEqual(await generation.request("final", b"picture"), b"test mesh")
            self.assertEqual(list((self.root / "generation").iterdir()), [])

    async def test_final_releases_draft(self):
        from scripts import gpu_worker
        with patch.object(gpu_worker, "stop_draft") as stop, patch.object(
            gpu_worker, "ready", return_value=False
        ), patch.object(gpu_worker.subprocess, "run") as run:
            (self.root / "mesh.glb").write_bytes(b"glTF" + bytes(8))
            gpu_worker.process(self.root, "final")
            stop.assert_called_once()
            run.assert_called_once()
