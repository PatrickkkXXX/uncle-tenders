// Storage for the API: the same calls as Netlify Blobs (get, getWithMetadata, set, setJSON, delete, list),
// kept in the SQLite database of the one Durable Object that runs the API.
// Every read sees the latest write, and the onlyIfMatch / onlyIfNew checks work as on Netlify,
// so order numbers, stock and the cash drawer stay correct when two screens save at the same moment.

let SQL = null;
let ENV = {};

export function bind(sql, env) {
  SQL = sql;
  ENV = env || {};
  SQL.exec(`CREATE TABLE IF NOT EXISTS blobs (
    store TEXT NOT NULL,
    key   TEXT NOT NULL,
    val   BLOB,
    meta  TEXT,
    etag  TEXT NOT NULL,
    PRIMARY KEY (store, key)
  )`);
}

/* settings and secrets from wrangler.jsonc / `wrangler secret put` */
export const env = (k) => {
  const v = ENV[k];
  return typeof v === "string" ? v : undefined;
};

const enc = new TextEncoder();
const dec = new TextDecoder();
const row = (store, key) => SQL.exec("SELECT val, meta, etag FROM blobs WHERE store = ? AND key = ?", store, key).toArray()[0];

function as(val, type) {
  const isText = typeof val === "string";
  if (type === "json") return JSON.parse(isText ? val : dec.decode(val));
  if (type === "arrayBuffer") return isText ? enc.encode(val).buffer : val;
  return isText ? val : dec.decode(val);
}

function toStored(data) {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  if (data instanceof Blob) throw new Error("store: pass an ArrayBuffer, not a Blob");
  return String(data);
}

export function getStore(opts) {
  const store = typeof opts === "string" ? opts : opts && opts.name;
  if (!store) throw new Error("store: name required");
  if (!SQL) throw new Error("store: not bound");

  const set = async (key, data, o = {}) => {
    const cur = SQL.exec("SELECT etag FROM blobs WHERE store = ? AND key = ?", store, key).toArray()[0];
    if (o.onlyIfNew && cur) return { modified: false };
    if (o.onlyIfMatch !== undefined && (!cur || cur.etag !== o.onlyIfMatch)) return { modified: false };
    const etag = crypto.randomUUID();
    const meta = o.metadata ? JSON.stringify(o.metadata) : null;
    SQL.exec("INSERT OR REPLACE INTO blobs (store, key, val, meta, etag) VALUES (?, ?, ?, ?, ?)", store, key, toStored(data), meta, etag);
    return { modified: true, etag };
  };

  return {
    async get(key, o = {}) {
      const r = row(store, key);
      return r ? as(r.val, o.type) : null;
    },
    async getWithMetadata(key, o = {}) {
      const r = row(store, key);
      return r ? { data: as(r.val, o.type), etag: r.etag, metadata: r.meta ? JSON.parse(r.meta) : {} } : null;
    },
    set,
    async setJSON(key, value, o = {}) {
      return set(key, JSON.stringify(value), o);
    },
    async delete(key) {
      SQL.exec("DELETE FROM blobs WHERE store = ? AND key = ?", store, key);
    },
    async list(o = {}) {
      const prefix = o.prefix || "";
      const blobs = SQL.exec(
        "SELECT key, etag FROM blobs WHERE store = ? AND substr(key, 1, ?) = ? ORDER BY key",
        store, prefix.length, prefix,
      ).toArray().map((r) => ({ key: r.key, etag: r.etag }));
      return { blobs, directories: [] };
    },
  };
}

/* ---------- one-off copy from Netlify (only while the MIGRATION_TOKEN secret is set) ---------- */
const b64ToBuf = (s) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };

async function sha256Hex(val) {
  const bytes = typeof val === "string" ? enc.encode(val) : new Uint8Array(val);
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* items: [{ store, key, text } | { store, key, b64, meta }] — written as-is, replacing what's there */
export function importItems(items) {
  let n = 0;
  for (const it of items) {
    if (!it || typeof it.store !== "string" || typeof it.key !== "string") throw new Error("bad item");
    const val = typeof it.b64 === "string" ? b64ToBuf(it.b64) : String(it.text ?? "");
    SQL.exec("INSERT OR REPLACE INTO blobs (store, key, val, meta, etag) VALUES (?, ?, ?, ?, ?)",
      it.store, it.key, val, it.meta && Object.keys(it.meta).length ? JSON.stringify(it.meta) : null, crypto.randomUUID());
    n++;
  }
  return n;
}

/* every key with its size and SHA-256, to check the copy matches Netlify byte for byte */
export async function inventory() {
  const out = [];
  for (const r of SQL.exec("SELECT store, key, val, meta FROM blobs ORDER BY store, key").toArray()) {
    const bytes = typeof r.val === "string" ? enc.encode(r.val) : new Uint8Array(r.val);
    out.push({ store: r.store, key: r.key, size: bytes.byteLength, sha256: await sha256Hex(r.val), meta: r.meta ? JSON.parse(r.meta) : {} });
  }
  return out;
}
