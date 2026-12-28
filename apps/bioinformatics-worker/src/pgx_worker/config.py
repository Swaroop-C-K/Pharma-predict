import os
import pathlib

def _load_dotenv():
    # Minimal .env reader (dev convenience). Real environments pass variables directly.
    here = pathlib.Path(__file__).resolve()
    cands = [pathlib.Path.cwd() / ".env"] + ([here.parents[4] / ".env"] if len(here.parents) > 4 else [])  # parents[4] is the repo root when run from a checkout
    for cand in cands:
        if cand.exists():
            for line in cand.read_text().splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip())
            break

_load_dotenv()
DATABASE_URL = os.environ.get("DATABASE_URL", "")
_p = pathlib.Path(__file__).resolve().parents
_REPO_ROOT = _p[4] if len(_p) > 4 else pathlib.Path("/")
_dir = pathlib.Path(os.environ.get("FILE_STORAGE_DIR", "./storage-private"))
# Relative paths resolve against the repo root so the API and the worker always agree on the folder.
FILE_STORAGE_DIR = str(_dir if _dir.is_absolute() else _REPO_ROOT / _dir)
POLL_SECONDS = float(os.environ.get("WORKER_POLL_SECONDS", "3"))
JOB_TIMEOUT_MINUTES = int(os.environ.get("WORKER_JOB_TIMEOUT_MINUTES", "30"))
