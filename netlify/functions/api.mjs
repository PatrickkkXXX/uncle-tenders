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


// ---------------- stock / inventory ----------------
// Quantities are kept in a base unit: g, oz, ml or pcs. The kitchen page shows kg / L when it reads better.
const UNITS = ["g", "oz", "ml", "pcs"];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
function defaultInventory(menu) {
  const I = (id, name, group, unit, qty, low) => ({ id, name, group, unit, qty, low, full: qty });
  const items = [
    I("chicken", "Boneless chicken", "Chicken", "g", 20000, 5000),
    I("breading", "Breading mix", "Chicken", "g", 10000, 2000),
    ...menu.flavors.filter((f) => f !== "Original").map((f) => I("sauce-" + slug(f), f + " sauce", "Sauces", "oz", 64, 16)),
    I("cheese-sauce", "Cheese sauce (animal fries)", "Sauces", "oz", 64, 16),
    I("cajun", "Cajun seasoning", "Sauces", "g", 1000, 200),
    ...menu.dips.map(([d]) => I("dip-" + slug(d), d + " dip", "Dips", "oz", 64, 16)),
    I("dip-chocolate", "Chocolate dip", "Dips", "oz", 32, 8),
    I("dip-caramel", "Caramel dip", "Dips", "oz", 32, 8),
    I("rice", "Rice (cooked)", "Sides", "g", 25000, 5000),
    I("fries", "Fries", "Sides", "g", 10000, 2000),
    I("mac", "Baked mac", "Sides", "g", 5000, 1000),
    I("churros", "Churros", "Sides", "pcs", 80, 20),
    I("coke", "Coke bottle", "Drinks", "pcs", 48, 12),
    I("sprite", "Sprite bottle", "Drinks", "pcs", 48, 12),
    I("royal", "Royal bottle", "Drinks", "pcs", 48, 12),
    I("water", "Water bottle", "Drinks", "pcs", 48, 12),
    I("coke-15", "Coke 1.5 L", "Drinks", "pcs", 12, 3),
    I("royal-15", "Royal 1.5 L", "Drinks", "pcs", 12, 3),
    I("dip-cup", "Dip cups (plastic)", "Packaging", "pcs", 1000, 200),
    I("bag", "Plastic bags", "Packaging", "pcs", 500, 100),
    I("utensils", "Plastic spoon & fork sets", "Packaging", "pcs", 500, 100),
    I("rice-box", "Rice meal containers", "Packaging", "pcs", 300, 50),
    I("flock-box", "Flock boxes", "Packaging", "pcs", 300, 50),
    I("box-small", "Bundle box (7 pcs)", "Packaging", "pcs", 100, 20),
    I("box-large", "Bundle box (15 pcs)", "Packaging", "pcs", 100, 20),
    I("box-barkada", "Barkada boxes", "Packaging", "pcs", 50, 10),
    I("fry-cup", "Fry cups", "Packaging", "pcs", 300, 50),
    I("mac-tray", "Foil trays (baked mac)", "Packaging", "pcs", 300, 50),
  ];
  const r = (all, takeout = []) => ({ all, takeout });
  const u = (ing, amt) => ({ ing, amt });
  const recipes = {
    R1: r([u("rice", 150)], [u("rice-box", 1), u("utensils", 1)]),
    R2: r([u("rice", 150)], [u("rice-box", 1), u("utensils", 1)]),
    C1: r([u("fries", 100), u("flock-box", 1)], [u("utensils", 1)]),
    C2: r([u("mac", 120), u("mac-tray", 1), u("flock-box", 1)], [u("utensils", 1)]),
    C3: r([u("fries", 100), u("mac", 120), u("mac-tray", 1), u("flock-box", 1)], [u("utensils", 1)]),
    B1: r([u("box-small", 1)]), B2: r([u("box-large", 1)]), B3: r([u("box-large", 1)]), BK: r([u("box-barkada", 1)]),
    A1: r([u("fries", 200), u("cajun", 5), u("fry-cup", 1)]),
    A2: r([u("fries", 200), u("cheese-sauce", 2), u("fry-cup", 1)]),
    A3: r([u("churros", 4)]),
    A4: r([u("mac", 150), u("mac-tray", 1)]),
    A5: r([u("rice", 150)]),
    D1: r([u("coke", 1)]), D2: r([u("sprite", 1)]), D3: r([u("royal", 1)]), D4: r([u("water", 1)]), D5: r([u("coke-15", 1)]), D6: r([u("royal-15", 1)]),
  };
  const flavors = {}; menu.flavors.forEach((f) => { if (f !== "Original") flavors[f] = u("sauce-" + slug(f), 0.25); });
  const dips = {}; menu.dips.forEach(([d]) => (dips[d] = u("dip-" + slug(d), 1))); dips.Chocolate = u("dip-chocolate", 1); dips.Caramel = u("dip-caramel", 1);
  return { items, recipes, perPiece: [u("chicken", 40), u("breading", 12)], flavors, dips, dipCup: "dip-cup", takeoutOrder: [u("bag", 1)], sample: true };
}
async function getInventory(req) {
  const st = shop();
  let cur = await st.getWithMetadata("inventory", { type: "json" });
  if (!cur) { const inv = defaultInventory(await getMenu(req)); await st.setJSON("inventory", inv, { onlyIfNew: true }); cur = await st.getWithMetadata("inventory", { type: "json" }); }
  return cur;
}
// Read-modify-write with a retry if someone else saved in between.
async function updateInventory(req, fn) {
  const st = shop();
  for (let i = 0; i < 8; i++) {
    const cur = await getInventory(req);
    const inv = structuredClone(cur.data);
    const out = await fn(inv);
    if (out === false) return cur.data;
    const res = await st.setJSON("inventory", inv, { onlyIfMatch: cur.etag });
    if (res.modified) return inv;
  }
  throw new Error("inventory busy");
}
async function addLog(entries) {
  if (!entries.length) return;
  const st = shop();
  for (let i = 0; i < 8; i++) {
    const cur = await st.getWithMetadata("stocklog", { type: "json" });
    const log = [...entries, ...((cur && cur.data && cur.data.log) || [])].slice(0, 300);
    const res = cur ? await st.setJSON("stocklog", { log }, { onlyIfMatch: cur.etag }) : await st.setJSON("stocklog", { log }, { onlyIfNew: true });
    if (res.modified) return;
  }
}
function usageFor(order, menu, inv) {
  const items = Object.fromEntries(menu.items.map((i) => [i.id, i]));
  const use = {};
  const add = (ing, amt) => { if (ing && amt > 0) use[ing] = (use[ing] || 0) + amt; };
  const takeout = order.mode === "takeout";
  for (const l of order.lines || []) {
    const it = items[l.id]; if (!it) continue;
    const q = l.qty || 1, rec = inv.recipes[l.id] || { all: [], takeout: [] };
    (rec.all || []).forEach((x) => add(x.ing, x.amt * q));
    if (takeout) (rec.takeout || []).forEach((x) => add(x.ing, x.amt * q));
    if (it.pcs) {
      (inv.perPiece || []).forEach((x) => add(x.ing, x.amt * it.pcs * q));
      const fl = l.fl || [];
      if (fl.length) fl.forEach((f) => { const s = inv.flavors[f]; if (s) add(s.ing, s.amt * (it.pcs / fl.length) * q); });
    }
    for (const [d, n] of Object.entries(l.dp || {})) { const s = inv.dips[d]; if (s) add(s.ing, s.amt * n * q); add(inv.dipCup, n * q); }
  }
  if (takeout) (inv.takeoutOrder || []).forEach((x) => add(x.ing, x.amt));
  for (const k of Object.keys(use)) use[k] = Math.round(use[k] * 100) / 100;
  return use;
}
async function applyUsage(req, order, sign, reason) {
  const menu = await getMenu(req);
  let used = {};
  await updateInventory(req, (inv) => {
    used = usageFor(order, menu, inv);
    for (const it of inv.items) if (used[it.id]) it.qty = Math.round((it.qty - sign * used[it.id]) * 100) / 100;
  });
  const at = Date.now();
  await addLog(Object.entries(used).map(([ing, amt]) => ({ at, ing, delta: -sign * amt, reason })));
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
        // Stock is used when the kitchen starts the order, and put back if a started order is cancelled.
        let stockMove = 0;
        if (["prep", "ready", "done"].includes(o.status) && !o.deducted) { o.deducted = true; stockMove = 1; }
        else if (o.status === "cancelled" && o.deducted) { o.deducted = false; stockMove = -1; }
        await st.setJSON(key, o);
        if (stockMove) { try { await applyUsage(req, o, stockMove, stockMove > 0 ? `Order #${o.no}` : `Cancelled #${o.no}`); } catch (e) { console.error("stock", e); } }
        return json(o);
      }


      // ----- stock -----
      if (parts[1] === "stock" && !parts[2] && method === "GET") {
        const cur = await getInventory(req);
        const lg = await shop().get("stocklog", { type: "json" });
        return json({ inv: cur.data, log: ((lg && lg.log) || []).slice(0, 80) });
      }
      if (parts[1] === "stock" && parts[2] === "adjust" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const amount = Number(b.amount);
        if (!Number.isFinite(amount) || amount < 0 || amount > 1e8) return bad("amount");
        const modeA = ["add", "set", "remove"].includes(b.mode) ? b.mode : null;
        if (!modeA) return bad("mode");
        let delta = 0, found = false;
        const inv = await updateInventory(req, (inv) => {
          const it = inv.items.find((x) => x.id === b.id); if (!it) return false;
          found = true; inv.sample = false;
          const before = it.qty;
          it.qty = Math.round((modeA === "add" ? before + amount : modeA === "remove" ? before - amount : amount) * 100) / 100;
          if (modeA === "set" || it.qty > (it.full || 0)) it.full = Math.max(it.full || 0, it.qty);
          delta = Math.round((it.qty - before) * 100) / 100;
        });
        if (!found) return bad("not_found", 404);
        const reason = { add: "Restock", set: "Count", remove: "Waste / used" }[modeA] + (str(b.note, 60) ? ` · ${str(b.note, 60)}` : "");
        await addLog([{ at: Date.now(), ing: b.id, delta, reason }]);
        return json({ inv });
      }
      if (parts[1] === "stock" && parts[2] === "item" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        const name = str(b.name, 50); if (!name) return bad("name");
        const unit = UNITS.includes(b.unit) ? b.unit : "pcs";
        const group = str(b.group, 30) || "Other";
        const low = Math.max(0, Number(b.low) || 0), full = Math.max(0, Number(b.full) || 0);
        const inv = await updateInventory(req, (inv) => {
          let it = b.id && inv.items.find((x) => x.id === b.id);
          if (it) Object.assign(it, { name, group, low, full: full || it.full, unit: it.unit === unit ? unit : unit });
          else { let id = slug(name) || "item"; while (inv.items.some((x) => x.id === id)) id += "-2"; const qty = Math.max(0, Number(b.qty) || 0); inv.items.push({ id, name, group, unit, qty, low, full: full || qty }); }
        });
        return json({ inv });
      }
      if (parts[1] === "stock" && parts[2] === "item" && parts[3] && method === "DELETE") {
        const inv = await updateInventory(req, (inv) => { inv.items = inv.items.filter((x) => x.id !== parts[3]); });
        return json({ inv });
      }
      if (parts[1] === "stock" && parts[2] === "usage" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        const inv = await updateInventory(req, (inv) => {
          const ids = new Set(inv.items.map((x) => x.id));
          const clean = (arr) => (Array.isArray(arr) ? arr.filter((x) => x && ids.has(x.ing) && Number(x.amt) > 0).map((x) => ({ ing: x.ing, amt: Math.round(Number(x.amt) * 1000) / 1000 })).slice(0, 20) : []);
          if (b.recipes && typeof b.recipes === "object") for (const [k, v] of Object.entries(b.recipes)) inv.recipes[k] = { all: clean(v.all), takeout: clean(v.takeout) };
          if (b.perPiece) inv.perPiece = clean(b.perPiece);
          if (b.takeoutOrder) inv.takeoutOrder = clean(b.takeoutOrder);
          if (b.flavors && typeof b.flavors === "object") for (const [f, v] of Object.entries(b.flavors)) if (v && ids.has(v.ing)) inv.flavors[f] = { ing: v.ing, amt: Math.max(0, Number(v.amt) || 0) };
          if (b.dips && typeof b.dips === "object") for (const [d, v] of Object.entries(b.dips)) if (v && ids.has(v.ing)) inv.dips[d] = { ing: v.ing, amt: Math.max(0, Number(v.amt) || 0) };
          if (typeof b.dipCup === "string" && (ids.has(b.dipCup) || b.dipCup === "")) inv.dipCup = b.dipCup;
          inv.sample = false;
        });
        return json({ inv });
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
