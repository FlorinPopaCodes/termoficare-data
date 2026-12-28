import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import collector


class CheckoutTest(unittest.TestCase):
    def test_quarantine_and_retry(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            remote = root / "origin"
            tree = root / "publisher"
            subprocess.run(["git", "init", "-q", "-b", "main", remote], check=True)
            subprocess.run(["git", "-C", remote, "-c", "user.name=Test", "-c",
                            "user.email=test@example.org", "commit", "-qm", "base", "--allow-empty"], check=True)
            with patch.multiple(collector, ROOT=root, TREE=tree, URL=remote.as_uri()):
                collector.checkout()
                lock = tree / ".git/HEAD.lock"
                lock.touch()
                with self.assertRaises(RuntimeError):
                    collector.checkout()
                os.utime(lock, (1, 1))
                (tree / "unpublished").write_text("keep")
                collector.checkout()
                collector.checkout()
                self.assertFalse((tree / ".git/HEAD.lock").exists())
                saved, = root.glob("quarantine-*")
                self.assertEqual((saved / "unpublished").read_text(), "keep")
                self.assertEqual(collector.git("status", "--porcelain"), "")


if __name__ == "__main__":
    unittest.main()
