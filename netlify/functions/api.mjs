// Uncle Tenders order API (Netlify Function + Netlify Blobs).
// Customers: read menu state, place orders, check their own order, send a payment reference.
// Owner: everything under /api/admin/* needs the OWNER_PASS environment variable (set in Netlify).
import { getStore } from "@netlify/blobs";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

export const config = { path: "/api/*" };

const STATUSES = ["new", "prep", "ready", "done", "cancelled"];
const PAYS = { counter: "Pay at counter", gcash: "GCash", maya: "Maya" };

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (error, status = 400) => json({ error }, status);
const manilaDay = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(t));
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const orders = () => getStore({ name: "orders", consistency: "strong" });
const shop = () => getStore({ name: "shop", consistency: "strong" });
const env = (k) => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];

let MENU = null, MENU_AT = 0;
async function getMenu(req) {
  if (!MENU || Date.now() - MENU_AT > 60_000) {
    const r = await fetch(new URL("/menu.json", req.url));
    if (!r.ok) throw new Error("menu.json could not be loaded");
    MENU = await r.json();
    MENU_AT = Date.now();
  }
  return MENU;
}

async function getSettings() {
  const s = (await shop().get("settings", { type: "json" })) || {};
  return { accepting: s.accepting !== false, soldOut: s.soldOut || {}, photos: s.photos || {} };
}

function ownerCheck(req) {
  const want = env("OWNER_PASS");
  if (!want) return "setup";
  const got = req.headers.get("x-owner-pass") || "";
  const h = (s) => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(h(got), h(want));
}

// Order ids look like 2026-11-29_<uuid>; stored under key 2026-11-29/<uuid>.
const keyFor = (id) => {
  const m = /^(\d{4}-\d{2}-\d{2})_([0-9a-f-]{36})$/.exec(id || "");
  return m ? `${m[1]}/${m[2]}` : null;
};
const publicView = (o) => ({ id: o.id, no: o.no, status: o.status, paid: o.paid, payRef: o.payRef || "", pay: o.pay, total: o.total });

async function nextNumber(day) {
  const st = orders(), key = `count/${day}`;
  for (let i = 0; i < 6; i++) {
    const cur = await st.getWithMetadata(key, { type: "json" });
    const n = (cur?.data?.n || 0) + 1;
    const res = cur ? await st.setJSON(key, { n }, { onlyIfMatch: cur.etag }) : await st.setJSON(key, { n }, { onlyIfNew: true });
    if (res.modified) return n;
  }
  return 900 + Math.floor(Math.random() * 99);
}

async function createOrder(req) {
  const settings = await getSettings();
  if (!settings.accepting) return bad("closed", 409);
  const b = await req.json().catch(() => null);
  if (!b) return bad("bad_request");
  const menu = await getMenu(req);
  const items = Object.fromEntries(menu.items.map((i) => [i.id, i]));
  const allDips = menu.dips.map((d) => d[0]);

  const mode = b.mode === "takeout" ? "takeout" : "dine";
  const table = str(b.table, 6).replace(/[^\w-]/g, "");
  if (mode === "dine" && !table) return bad("table");
  const name = str(b.name, 40);
  if (!name) return bad("name");
  const phone = str(b.phone, 20);
  if (phone && !/^(\+?63|0)9\d{9}$/.test(phone.replace(/[\s-]/g, ""))) return bad("phone");
  const pay = PAYS[b.pay] ? b.pay : null;
  if (!pay) return bad("pay");
  const time = str(b.time, 30) || "ASAP";
  const note = str(b.note, 200);
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 40) return bad("lines");

  const lines = [];
  let total = 0;
  for (const l of b.lines) {
    const it = items[l?.id];
    if (!it) return bad("item");
    if (settings.soldOut[it.id]) return bad("sold_out", 409);
    const qty = l.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) return bad("qty");
    let fl = [];
    if (it.fl) {
      fl = Array.isArray(l.fl) ? l.fl.filter((f) => menu.flavors.includes(f)) : [];
      if (fl.length !== it.fl || new Set(fl).size !== fl.length) return bad("flavors");
    }
    const dp = {};
    if (it.dp) {
      const allowed = it.dipList || allDips;
      let sum = 0;
      for (const [k, v] of Object.entries(l.dp || {})) {
        if (!allowed.includes(k) || !Number.isInteger(v) || v < 1) return bad("dips");
        dp[k] = v;
        sum += v;
      }
      if (sum !== it.dp) return bad("dips");
    }
    const lnote = str(l.note, 120);
    const o = [];
    if (fl.length) o.push(fl.join(", "));
    const de = Object.entries(dp);
    if (de.length) o.push("Dips: " + de.map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join(", "));
    if (lnote) o.push(`“${lnote}”`);
    const t = it.p * qty;
    total += t;
    lines.push({ id: it.id, n: `${/^[RCB]\d$/.test(it.id) ? it.id + " " : ""}${it.n}`, qty, fl, dp, note: lnote, o, t });
  }

  const day = manilaDay();
  const uuid = randomUUID();
  const id = `${day}_${uuid}`;
  const n = await nextNumber(day);
  const order = {
    id, no: String(n).padStart(3, "0"), at: Date.now(), status: "new", paid: false, payRef: "",
    mode, modeL: mode === "dine" ? "Dine-in" : "Take-out", table: mode === "dine" ? table : "",
    when: mode === "dine" ? `Table ${table}` : `Pick up ${time}`, name, phone, pay, payL: PAYS[pay], note, lines, total,
  };
  await orders().setJSON(`${day}/${uuid}`, order);
  return json(order, 201);
}

export default async (req) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  try {
    // ----- public -----
    if (parts[0] === "state" && method === "GET") return json(await getSettings());

    if (parts[0] === "photo" && parts[1] && method === "GET") {
      const r = await shop().getWithMetadata(`photo/${parts[1]}`, { type: "arrayBuffer" });
      if (!r) return new Response("Not found", { status: 404 });
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }

    if (parts[0] === "orders" && !parts[1] && method === "POST") return await createOrder(req);

    if (parts[0] === "orders" && parts[1] && !["admin"].includes(parts[1])) {
      const key = keyFor(parts[1]);
      if (!key) return bad("not_found", 404);
      const st = orders();
      const o = await st.get(key, { type: "json" });
      if (!o) return bad("not_found", 404);
      if (!parts[2] && method === "GET") return json(publicView(o));
      if (parts[2] === "payref" && method === "POST") {
        if (o.paid || o.pay === "counter") return bad("not_allowed");
        const b = await req.json().catch(() => ({}));
        const ref = str(b.ref, 40);
        if (ref.length < 4) return bad("bad_ref");
        o.payRef = ref;
        o.updated = Date.now();
        await st.setJSON(key, o);
        return json(publicView(o));
      }
    }

    // ----- owner -----
    if (parts[0] === "admin") {
      const ok = ownerCheck(req);
      if (ok === "setup") return bad("setup", 503);
      if (!ok) {
        await new Promise((r) => setTimeout(r, 1200));
        return bad("unauthorized", 401);
      }
      if (parts[1] === "check") return json({ ok: true });

      if (parts[1] === "orders" && !parts[2] && method === "GET") {
        const q = url.searchParams.get("day") || "";
        const day = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : manilaDay();
        const st = orders();
        const { blobs } = await st.list({ prefix: `${day}/` });
        const list = (await Promise.all(blobs.map((x) => st.get(x.key, { type: "json" })))).filter(Boolean);
        list.sort((a, b) => b.at - a.at);
        return json({ day, orders: list });
      }

      if (parts[1] === "orders" && parts[2] && method === "PATCH") {
        const key = keyFor(parts[2]);
        if (!key) return bad("not_found", 404);
        const st = orders();
        const o = await st.get(key, { type: "json" });
        if (!o) return bad("not_found", 404);
        const b = await req.json().catch(() => ({}));
        if (STATUSES.includes(b.status)) o.status = b.status;
        if (typeof b.paid === "boolean") o.paid = b.paid;
        o.updated = Date.now();
        await st.setJSON(key, o);
        return json(o);
      }

      if (parts[1] === "settings" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        const menu = await getMenu(req);
        const s = await getSettings();
        if (typeof b.accepting === "boolean") s.accepting = b.accepting;
        if (b.soldOut && typeof b.soldOut === "object") {
          s.soldOut = {};
          for (const k of Object.keys(b.soldOut)) if (b.soldOut[k] && menu.items.some((i) => i.id === k)) s.soldOut[k] = true;
        }
        await shop().setJSON("settings", s);
        return json(s);
      }

      if (parts[1] === "photo" && parts[2]) {
        const menu = await getMenu(req);
        if (!menu.items.some((i) => i.id === parts[2])) return bad("bad_item");
        const s = await getSettings();
        if (method === "PUT") {
          const b = await req.json().catch(() => ({}));
          const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.data || "");
          if (!m) return bad("bad_image");
          const buf = Buffer.from(m[2], "base64");
          if (buf.length > 1_500_000) return bad("too_big", 413);
          await shop().set(`photo/${parts[2]}`, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { metadata: { type: m[1] } });
          s.photos = { ...s.photos, [parts[2]]: Date.now().toString(36) };
        } else if (method === "DELETE") {
          await shop().delete(`photo/${parts[2]}`);
          delete s.photos[parts[2]];
        } else return bad("not_found", 404);
        await shop().setJSON("settings", s);
        return json(s);
      }
    }
    return bad("not_found", 404);
  } catch (e) {
    console.error(e);
    return bad("server", 500);
  }
};
