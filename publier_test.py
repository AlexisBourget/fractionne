import contextlib
import io
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import publier


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        (root / ".vercel").mkdir()
        (root / ".vercel" / "project.json").touch()
        self.root_patch = patch.object(publier, "ROOT", root)
        self.root_patch.start()
        self.addCleanup(self.root_patch.stop)

    def execute(self, *, dirty=False, fail_push=False, upstream="abc"):
        calls = []

        def fake_run(command, *, capture=False):
            calls.append(command)
            if command[:2] == ["git", "push"] and fail_push:
                raise subprocess.CalledProcessError(1, command)
            output = ""
            if command[:2] == ["git", "status"] and dirty:
                output = " M app.js\n"
            elif command == ["git", "symbolic-ref", "--quiet", "--short", "HEAD"]:
                output = "main\n"
            elif command == ["git", "config", "--get", "branch.main.remote"]:
                output = "origin\n"
            elif command == ["git", "config", "--get", "branch.main.merge"]:
                output = "refs/heads/main\n"
            elif command == ["git", "rev-parse", "HEAD"]:
                output = "abc\n"
            elif command == ["git", "rev-parse", "@{upstream}"]:
                output = upstream + "\n"
            return subprocess.CompletedProcess(command, 0, stdout=output)

        with patch.object(publier.shutil, "which", return_value="vercel-test"), \
             patch.object(publier, "run", side_effect=fake_run), \
             contextlib.redirect_stdout(io.StringIO()), \
             contextlib.redirect_stderr(io.StringIO()):
            result = publier.main()
        return result, calls

    def test_push_precedes_deployment(self):
        result, calls = self.execute()
        self.assertEqual(result, 0)
        self.assertLess(calls.index(["git", "push", "origin", "HEAD:refs/heads/main"]),
                        calls.index(["vercel-test", "--prod"]))

    def test_failed_push_stops_deployment(self):
        result, calls = self.execute(fail_push=True)
        self.assertEqual(result, 1)
        self.assertNotIn(["vercel-test", "--prod"], calls)

    def test_dirty_worktree_or_different_upstream_stops_deployment(self):
        for kwargs in ({"dirty": True}, {"upstream": "different"}):
            with self.subTest(**kwargs):
                result, calls = self.execute(**kwargs)
                self.assertEqual(result, 1)
                self.assertNotIn(["vercel-test", "--prod"], calls)

    def test_missing_vercel_stops_before_git(self):
        with patch.object(publier.shutil, "which", return_value=None), \
             patch.object(publier, "run") as run, \
             contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(publier.main(), 1)
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
