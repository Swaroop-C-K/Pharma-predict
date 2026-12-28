import argparse
from .config import POLL_SECONDS
from .jobs import run_forever_or_once

ap = argparse.ArgumentParser(description="PGx bioinformatics worker")
ap.add_argument("--once", action="store_true", help="process queued jobs then exit")
args = ap.parse_args()
n = run_forever_or_once(args.once, POLL_SECONDS)
if args.once:
    print(f"processed {n} job(s)")
