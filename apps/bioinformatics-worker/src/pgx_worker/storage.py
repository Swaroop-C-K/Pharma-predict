import hashlib
import os
import pathlib
import shutil


class Storage:
    """Private local-disk store. Keys are server-generated; every resolved path must stay inside the root."""

    def __init__(self, root: str):
        self.root = pathlib.Path(root).resolve()

    def resolve(self, key: str) -> pathlib.Path:
        p = (self.root / key).resolve()
        if self.root not in p.parents:
            raise ValueError("Storage key escapes the storage root")
        return p

    def move(self, key: str, new_key: str) -> None:
        src, dst = self.resolve(key), self.resolve(new_key)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dst))

    @staticmethod
    def sha256(path: pathlib.Path) -> str:
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        return h.hexdigest()

    @staticmethod
    def size(path: pathlib.Path) -> int:
        return os.path.getsize(path)
