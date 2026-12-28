#!/usr/bin/env python3
"""Install outside the git checkout. Capture, then publish under a separate lock."""
import fcntl
import gzip
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
REPO = "FlorinPopaCodes/termoficare-data"
URL = "https://github.com/" + REPO + ".git"
SOURCE = "https://www.cmteb.ro/functionare_sistem_termoficare.php"
PENDING = ROOT / "pending"
ARCHIVE = ROOT / "archive"
TREE = ROOT / "publisher"


def atomic(path, data):
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("wb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    tmp.replace(path)


def capture():
    epoch = int(time.time())
    data = subprocess.check_output(["curl", "-fsSL", "--proto", "=https", "--max-time", "60",
                                    "--max-filesize", "8388608", SOURCE], timeout=70)
    if not data.strip() or len(data) >= 8 * 1024 * 1024:
        raise ValueError("Empty or oversized CMTEB page")
    data.decode("utf-8")
    # The unacknowledged copy survives a crash even during compression.
    atomic(PENDING / f"{epoch}.html", data)
    atomic(ARCHIVE / f"{epoch}.html.gz", gzip.compress(data))
    atomic(ROOT / "last-capture", str(epoch).encode())
    print(epoch, "captured", len(data), "bytes", flush=True)


def git(*args):
    return subprocess.check_output(["git", "-C", TREE, *args], text=True, timeout=120).strip()


def checkout():
    if TREE.exists():
        locks = list((TREE / ".git").rglob("*.lock"))
        if any(time.time() - f.stat().st_mtime < 600 for f in locks):
            raise RuntimeError("Recent Git lock; retry later")
        try:
            dirty = (locks or git("remote", "get-url", "origin") != URL or
                     git("branch", "--show-current") != "main" or
                     git("status", "--porcelain") or git("rev-list", "origin/main..HEAD"))
        except subprocess.CalledProcessError:
            dirty = True
        if not dirty:
            git("fetch", "--quiet", "origin", "main")
            if not git("rev-list", "origin/main..HEAD"):
                git("merge", "--ff-only", "--quiet", "origin/main")
                return
        saved = ROOT / ("quarantine-" + str(time.time_ns()))
        TREE.rename(saved)
        print("Preserved checkout in", saved, flush=True)
    if shutil.disk_usage(ROOT).free < 2 * 1024**3:
        raise RuntimeError("Insufficient space to clone safely")
    subprocess.run(["git", "-c", "pack.threads=1", "clone", "--quiet", "--depth=1", "--branch=main", URL, TREE],
                   check=True, timeout=480)
    git("config", "user.name", "Termoficare scraper")
    git("config", "user.email", "termoficare-scraper@users.noreply.github.com")
    git("config", "fetch.unpackLimit", "1")


def integer(name):
    path = ROOT / name
    return int(path.read_text()) if path.exists() else 0


def status(name):
    files = sorted(PENDING.glob("[0-9]*.html"))
    value = dict(capture=integer("last-capture"), oldest=int(files[0].stem) if files else 0,
                 failures=integer("failures"))
    key = "SCRAPER_STATUS_" + name
    secret = next(line[9:] for line in (ROOT / "token.env").read_text().splitlines()
                  if line.startswith("GH_TOKEN="))
    req = Request("https://api.github.com/repos/" + REPO + "/actions/variables/" + key,
                  data=json.dumps(dict(name=key, value=json.dumps(value))).encode(),
                  headers={"Authorization": "Bearer " + secret, "Content-Type": "application/json"},
                  method="PATCH")
    try:
        with urlopen(req, timeout=30) as response:
            print(name, "status", value, response.status)
    except HTTPError as error:
        if error.code != 404:
            raise
        create = Request(req.full_url.rsplit("/", 1)[0], data=req.data, headers=req.headers, method="POST")
        with urlopen(create, timeout=30) as response:
            print(name, "registered", value, response.status)


def main():
    os.umask(0o077)
    name = sys.argv[1]
    if not re.fullmatch("[A-Z0-9_]+", name):
        raise ValueError("Invalid host name")
    for directory in (PENDING, ARCHIVE):
        directory.mkdir(exist_ok=True)
    captured = True
    try:
        capture()
    except Exception as error:
        print("Capture failed:", error, file=sys.stderr)
        captured = False
    if not (ROOT / "publish.sh").exists():
        return int(not captured)
    with (ROOT / "publisher.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 1
        try:
            if any(PENDING.glob("[0-9]*.html")):
                checkout()
                subprocess.run([ROOT / "publish.sh", name], check=True, cwd=ROOT, timeout=720)
                atomic(ROOT / "failures", b"0")
        except Exception:
            atomic(ROOT / "failures", str(integer("failures") + 1).encode())
            raise
        finally:
            status(name)
    return int(not captured)


if __name__ == "__main__":
    sys.exit(main())
