"""Publie les commits courants sur GitHub puis déploie sur Vercel."""

import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def run(command, *, capture=False):
    return subprocess.run(
        command, cwd=ROOT, check=True, text=True,
        stdout=subprocess.PIPE if capture else None,
    )


def require_clean_worktree():
    status = run(["git", "status", "--porcelain", "--untracked-files=all"], capture=True)
    if status.stdout.strip():
        raise RuntimeError(
            "Des fichiers sont modifiés ou non suivis. "
            "Vérifie-les et crée un commit avant de publier."
        )


def main():
    try:
        vercel = shutil.which("vercel.cmd" if sys.platform == "win32" else "vercel")
        if not vercel:
            raise RuntimeError("Vercel CLI introuvable. Installe-la et connecte-toi avant de publier.")
        if not (ROOT / ".vercel" / "project.json").is_file():
            raise RuntimeError("Projet Vercel non lié : exécute d'abord 'vercel link'.")

        require_clean_worktree()
        branch = run(["git", "symbolic-ref", "--quiet", "--short", "HEAD"], capture=True).stdout.strip()
        remote = run(["git", "config", "--get", f"branch.{branch}.remote"], capture=True).stdout.strip()
        target = run(["git", "config", "--get", f"branch.{branch}.merge"], capture=True).stdout.strip()
        if not remote or remote == "." or not target.startswith("refs/heads/"):
            raise RuntimeError("La branche doit suivre une branche distante ; configure son suivi Git.")
        print("Synchronisation GitHub...", flush=True)
        run(["git", "fetch", remote])
        run(["git", "push", remote, f"HEAD:{target}"])

        require_clean_worktree()
        head = run(["git", "rev-parse", "HEAD"], capture=True).stdout.strip()
        upstream = run(["git", "rev-parse", "@{upstream}"], capture=True).stdout.strip()
        if head != upstream:
            raise RuntimeError("La branche locale ne correspond pas à sa branche distante ; déploiement annulé.")

        print("Déploiement Vercel en production...", flush=True)
        run([vercel, "--prod"])
        print("Publication terminée.", flush=True)
        return 0
    except subprocess.CalledProcessError as error:
        print(f"Échec de la commande {error.cmd[0]} (code {error.returncode}). Publication arrêtée.", file=sys.stderr)
    except (OSError, RuntimeError) as error:
        print(f"Publication arrêtée : {error}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
