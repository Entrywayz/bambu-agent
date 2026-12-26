import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.wsl_profile import configure, updated


class ProfileTests(unittest.TestCase):
    def test_create(self):
        self.assertEqual(updated("")[0], "[wsl2]\r\nmemory=24GB\r\nswap=50GB\r\n")

    def test_merge_and_repeat(self):
        old = "# keep\n[wsl2]\nMemory = 16GB # old\nswap=4GB\nprocessors=8\n[experimental]\nswap=3GB\n"
        new, _ = updated(old)
        self.assertIn("Memory = 24GB # old", new)
        self.assertIn("swap=50GB\r\nprocessors=8", new)
        self.assertIn("[experimental]\r\nswap=3GB", new)
        self.assertEqual(updated(new)[0], new)

    def test_duplicate(self):
        with self.assertRaises(ValueError):
            updated("[wsl2]\nswap=2GB\nswap=3GB")

    @patch("scripts.wsl_profile.shutil.disk_usage")
    def test_backup_and_space(self, usage):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / ".wslconfig"
            old = b"[wsl2]\nswap=8GB"
            target.write_bytes(old)
            usage.return_value.free = 1024
            with self.assertRaises(RuntimeError):
                configure(target, folder)
            self.assertEqual(target.read_bytes(), old)
            usage.return_value.free = 100 * 1024**3
            self.assertTrue(configure(target, folder))
            self.assertFalse(configure(target, folder))
            self.assertEqual(next(Path(folder).glob("*.backup-*")).read_bytes(), old)

    def test_panel_to_wsl(self):
        from app import hardware
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            hardware.save(root, {**hardware.DEFAULTS, "memory": 22, "swap": 48})
            profile = hardware.read(root)
            text, _ = updated("", profile["memory"], profile["swap"])
            self.assertIn("swap=48GB", text)
            self.assertIn("memory=22GB", text)
            for key, value in (("jobs", 0), ("resolution", 330), ("swap", 300), ("steps", True)):
                with self.assertRaises(ValueError):
                    hardware.save(root, {**profile, key: value})
            self.assertEqual(hardware.read(root), profile)
