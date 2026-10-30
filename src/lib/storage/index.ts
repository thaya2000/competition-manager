import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface StoredFile {
  url: string;
}

export interface Storage {
  /** Store bytes under a folder; returns a URL the browser can load. */
  put(folder: string, fileName: string, data: Buffer, contentType: string): Promise<StoredFile>;
}

const safeName = (n: string) => n.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-60) || "file";

const localStorageImpl: Storage = {
  async put(folder, fileName, data) {
    const rel = path.posix.join("uploads", safeName(folder), `${randomUUID()}-${safeName(fileName)}`);
    const abs = path.join(process.cwd(), "public", ...rel.split("/"));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, data);
    return { url: `/${rel}` };
  },
};

const blobStorage: Storage = {
  async put(folder, fileName, data, contentType) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`${safeName(folder)}/${randomUUID()}-${safeName(fileName)}`, data, {
      access: "public",
      contentType,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    return { url: blob.url };
  },
};

/** Vercel Blob when BLOB_READ_WRITE_TOKEN is set, else local public/uploads (dev). */
export function getStorage(): Storage {
  return process.env.BLOB_READ_WRITE_TOKEN ? blobStorage : localStorageImpl;
}
