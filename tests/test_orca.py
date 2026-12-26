import json
import tempfile
import unittest
import zipfile
from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException, UploadFile

from app import config, main, orca, slicing


class OrcaTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.enterContext(patch.object(config, "UPLOAD_DIR", self.root))
        self.enterContext(patch.object(config, "PRINTER", {"host": "test"}))
        self.preset("machine", "base", instantiation="false", printable_height="180",
                    printable_area=["0x0", "180x0", "180x190", "0x190"])
        self.preset("machine", "template", instantiation="false", machine_start_gcode="; test")
        self.preset("machine", "A1", inherits="base", include=["template"],
                    printer_model="A1 mini", nozzle_diameter=["0.4"])
        self.preset("machine", "My printer", user=True, inherits="A1")
        self.preset("filament", "PLA", compatible_printers=["A1"], filament_type=["PLA"])
        self.preset("filament", "Wrong", compatible_printers=["X1"])
        self.preset("process", "Fine", user=True, layer_height="0.12", post_process=["unused"])
        self.choice = orca.Selection(machine="My printer", process="Fine", filament="PLA")
        self.tray = {"unit": 1, "slot": 1, "global_slot": 5, "filament_type": "PLA"}
        self.enterContext(patch.object(main.bambu.bambu, "filament",
                                       AsyncMock(return_value={"trays": [self.tray]})))

    def preset(self, kind, name, user=False, **fields):
        folder = self.root / ("user/default" if user else "BBL") / kind
        folder.mkdir(parents=True, exist_ok=True)
        data = {"name": name, "from": "user" if user else "system", **fields}
        (folder / f"{name}.json").write_text(json.dumps(data))

    def catalog(self):
        return orca.Catalog(self.root / "BBL", self.root / "user")

    async def test_inheritance_includes_and_user_profile(self):
        catalog = self.catalog()
        self.assertEqual(len(catalog.items["machine"]), 2)
        self.assertEqual(catalog.items["machine"][0]["volume"], [180, 190, 180])
        self.assertEqual(catalog.export(self.choice, self.root), "PLA")
        p = json.loads((self.root / "machine.json").read_text())
        self.assertEqual(p["machine_start_gcode"], "; test")
        self.assertNotIn("inherits", p)
        self.assertNotIn("include", p)
        self.assertNotIn("post_process", (self.root / "process.json").read_text())

    async def test_invalid_profiles(self):
        self.preset("process", "Loop", inherits="Loop")
        self.preset("process", "Broken", inherits="Unknown")
        catalog = self.catalog()
        self.assertEqual(catalog.skipped, 2)
        for bad in ("Wrong", "../../etc/passwd"):
            self.choice.filament = bad
            with self.assertRaises(HTTPException):
                catalog.export(self.choice, self.root)

    async def test_ams_pipeline(self):
        async def run(*cmd, **kwargs):
            machine, process = cmd[cmd.index("--load-settings") + 1].split(";")
            self.assertIn("My printer", Path(machine).read_text())
            self.assertIn("0.12", Path(process).read_text())
            with zipfile.ZipFile(cmd[cmd.index("--export-3mf") + 1], "w") as archive:
                archive.writestr("Metadata/plate_1.gcode", "; fake")
            return AsyncMock(returncode=0, communicate=AsyncMock(return_value=(None, b"")))

        self.enterContext(patch("asyncio.create_subprocess_exec", run))
        self.enterContext(patch.object(orca, "catalog", return_value=self.catalog()))
        send = self.enterContext(patch.object(main.bambu.bambu, "upload", AsyncMock(return_value={})))
        start = self.enterContext(patch.object(main.bambu.bambu, "print_file", AsyncMock()))
        response = await main.upload(UploadFile(BytesIO(b"mesh"), filename="part.stl"),
                                     presets=self.choice.model_dump_json(), ams_slot=5)
        self.assertTrue(response["remote"].endswith(".3mf"))
        self.assertTrue(zipfile.is_zipfile(send.await_args.args[0]))
        start.assert_not_awaited()
        request = main.PrintRequest(file=response["remote"], use_ams=True, ams_mapping=[5])
        self.tray["filament_type"] = "PETG"
        with self.assertRaises(HTTPException):
            await main.print_file(request)
        start.assert_not_awaited()
        self.tray["filament_type"] = "PLA"
        await main.print_file(request)
        self.assertEqual(start.await_args.kwargs["ams_mapping"], [5])

    async def test_ams_excludes_empty_and_gcode(self):
        for slot in (0, 1, 4):
            with self.assertRaises(HTTPException):
                await main.verify_slot(slot)
        self.tray["filament_type"] = "empty"
        with self.assertRaises(HTTPException):
            await main.verify_slot(5)
        with self.assertRaises(HTTPException):
            await slicing.prepare(self.root / "part.gcode", keep_project=True)
