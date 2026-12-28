import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import { storageRoot } from "../config.js";
import { HttpError } from "./errors.js";

// Private local-disk object store. Keys are always server-generated (never from user input) and must stay inside the root.
export class LocalStorage {
  constructor(public root = storageRoot) {}
  resolve(key: string) {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(this.root + path.sep)) throw new Error("storage key escapes root");
    return p;
  }
  // Streams to <key>.part while hashing and enforcing a hard byte limit, then renames. Never buffers the file in memory.
  async write(key: string, src: Readable, maxBytes: number): Promise<{ sha256: string; bytes: number }> {
    const final = this.resolve(key), tmp = `${final}.part`;
    await fs.promises.mkdir(path.dirname(final), { recursive: true, mode: 0o700 });
    const hash = crypto.createHash("sha256");
    let bytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        bytes += chunk.length;
        if (bytes > maxBytes) return cb(new HttpError(413, "FILE_TOO_LARGE", "Upload exceeds the declared size"));
        hash.update(chunk); cb(null, chunk);
      },
    });
    try {
      await pipeline(src, counter, fs.createWriteStream(tmp, { mode: 0o600 }));
      await fs.promises.rename(tmp, final);
    } catch (e) {
      await fs.promises.rm(tmp, { force: true });
      throw e;
    }
    return { sha256: hash.digest("hex"), bytes };
  }
  async head(key: string, n = 16) {
    const fh = await fs.promises.open(this.resolve(key), "r");
    try { const b = Buffer.alloc(n); const { bytesRead } = await fh.read(b, 0, n, 0); return b.subarray(0, bytesRead); } finally { await fh.close(); }
  }
  async move(key: string, newKey: string) {
    const dst = this.resolve(newKey);
    await fs.promises.mkdir(path.dirname(dst), { recursive: true, mode: 0o700 });
    await fs.promises.rename(this.resolve(key), dst);
  }
  async remove(key: string) { await fs.promises.rm(this.resolve(key), { force: true }); }
}
export const storage = new LocalStorage();
