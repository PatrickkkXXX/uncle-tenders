// Uncle Tenders order API. Runs inside one Durable Object on Cloudflare (see worker/index.mjs),
// storing everything through worker/store.mjs, which works like the Netlify Blobs API this was written for.
// Customers: read menu state, place orders, check their own order, send a payment reference.
// Owner: everything under /api/admin/* needs the OWNER_PASS secret (wrangler secret put OWNER_PASS).
import { getStore, env } from "./store.mjs";
import { Buffer } from "node:buffer";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import FILE_MENU from "../menu.json";

const STATUSES = ["new", "prep", "ready", "done", "cancelled"];
const PAYS = { counter: "Pay at counter", gcash: "GCash", maya: "Maya" };
/* Pick-up orders placed on the website must be paid with GCash or Maya first. They wait (hold: true), hidden from
   the kitchen, until the cashier matches the payment in the shop's GCash/Maya app and confirms it.
   Without a reference number they cancel themselves after HOLD_MIN minutes. */
const HOLD_MIN = 30;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (error, status = 400) => json({ error }, status);
const forbidden = () => bad("forbidden", 403);
const manilaDay = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(t));
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const orders = () => getStore({ name: "orders", consistency: "strong" });
const shop = () => getStore({ name: "shop", consistency: "strong" });

let MENU = null, MENU_AT = 0;
// The menu edited in the kitchen page is stored in Blobs; menu.json in the repo is the starting point.
async function getMenu(req) {
  if (!MENU || Date.now() - MENU_AT > 20_000) {
    const st = getStore({ name: "shop", consistency: "strong" });
    const saved = await st.get("menu", { type: "json" });
    const file = structuredClone(FILE_MENU); /* menu.json is bundled into the Worker at deploy time */
    if (saved && file && (Number(file.rev) || 0) > (Number(saved.rev) || 0)) {
      /* a newer menu.json was pushed: use its items, flavors and dips, keep the owner's shop details (hours, GCash numbers, links) */
      try {
        const merged = cleanMenu({ ...file, shop: { ...file.shop, ...(saved.shop || {}) } });
        await st.setJSON(`menu-backup-${Number(saved.rev) || 0}`, saved);
        await st.setJSON("menu", merged);
        MENU = merged; MENU_AT = Date.now();
        await syncMenuStock(req, merged, true);
      } catch (e) { console.error("menu upgrade", e); MENU = saved; }
    } else if (saved) MENU = saved;
    else if (file) MENU = file;
    else throw new Error("menu.json could not be loaded");
    MENU_AT = Date.now();
  }
  return MENU;
}
const ART_KINDS = ["meal", "box", "big", "fries", "churros", "mac", "rice", "bottle", "dip"];
function cleanMenu(b) {
  const S = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const N = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo; };
  const err = (m) => { throw Object.assign(new Error(m), { code: m }); };
  if (!b || typeof b !== "object") err("bad_menu");
  const flavors = [...new Set((b.flavors || []).map((f) => S(f, 30)).filter(Boolean))].slice(0, 20);
  if (!flavors.length) err("flavors");
  const dips = []; const seenD = new Set();
  for (const d of b.dips || []) { const n = S(d && d[0], 30), c = /^#[0-9a-f]{6}$/i.test(d && d[1]) ? d[1] : "#f4ecd2"; if (n && !seenD.has(n)) { seenD.add(n); dips.push([n, c]); } }
  const categories = []; const seenC = new Set();
  for (const c of b.categories || []) { const id = S(c && c[0], 20).toLowerCase().replace(/[^a-z0-9-]/g, ""), n = S(c && c[1], 30); if (id && n && !seenC.has(id)) { seenC.add(id); categories.push([id, n, S(c[2], 80), S(c[3], 30), S(c[4], 80)]); } }
  if (!categories.length) err("categories");
  const items = []; const seenI = new Set();
  for (const it of (b.items || []).slice(0, 120)) {
    const id = S(it.id, 6).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!id || seenI.has(id)) err("item_id"); seenI.add(id);
    const n = S(it.n, 50); if (!n) err("item_name");
    if (!seenC.has(it.c)) err("item_category");
    const o = { id, c: it.c, n, d: S(it.d, 120), p: N(it.p, 0, 100000) };
    if (S(it.d_tl, 120)) o.d_tl = S(it.d_tl, 120);
    const pcs = N(it.pcs, 0, 200); if (pcs) o.pcs = pcs;
    const fl = N(it.fl, 0, flavors.length); if (fl) o.fl = fl;
    const dp = N(it.dp, 0, 10); if (dp) o.dp = dp;
    if (["hf", "sf"].includes(it.flSet)) o.flSet = it.flSet;
    const dipOz = Number(it.dipOz); if (Number.isFinite(dipOz) && dipOz > 0) o.dipOz = Math.min(64, Math.round(dipOz * 10) / 10); /* bigger dip, e.g. the 4 oz Additional dip */ /* only House favorites or only Signature flavors */
    if (Array.isArray(it.dipList)) { const dl = [...new Set(it.dipList.map((x) => S(x, 30)).filter(Boolean))].slice(0, 10); if (dl.length) o.dipList = dl; }
    if (typeof it.img === "string" && /^\/img\/[\w.-]+\.(jpe?g|png|webp)$/i.test(it.img)) o.img = it.img;
    const tag = S(it.tag, 20); if (tag) o.tag = tag;
    if (it.hidden) o.hidden = true;
    const a = it.a && typeof it.a === "object" ? it.a : {};
    o.a = { k: ART_KINDS.includes(a.k) ? a.k : "box" };
    for (const k of ["t", "fries", "mac", "cups", "cajun", "animal", "big"]) if (Number.isFinite(Number(a[k])) && Number(a[k]) > 0) o.a[k] = N(a[k], 0, 30);
    for (const k of ["col", "lab"]) if (/^#[0-9a-f]{6}$/i.test(a[k] || "")) o.a[k] = a[k];
    items.push(o);
  }
  if (!items.length) err("items");
  const sh = b.shop || {}, pay = sh.pay || {};
  const P = (x) => ({ label: S(x && x.label, 20), number: S(x && x.number, 40), name: S(x && x.name, 50) });
  const url = (u, def) => (/^https:\/\/[\w.-]+\/\S*$/.test(u || "") ? u.slice(0, 200) : def);
  const shop = { name: S(sh.name, 40) || "Uncle Tenders", facebook: url(sh.facebook, "https://www.facebook.com/share/18Tdt9rLy5/"), address: S(sh.address, 160) || "Poblacion Sur, Santa Maria, 2705 Ilocos Sur", pin: (/^-?\d{1,2}\.\d{3,8},\s*-?\d{1,3}\.\d{3,8}$/.test(S(sh.pin, 40)) ? S(sh.pin, 40).replace(/\s/g, "") : ""), instagram: (S(sh.instagram, 40).replace(/^@/, "").replace(/[^\w.]/g, "") || "uncle.tenders"), messenger: url(sh.messenger, "https://m.me/uncletenders"), openMinutes: N(sh.openMinutes, 0, 1439), closeMinutes: N(sh.closeMinutes, 1, 1440), pay: { gcash: { ...P(pay.gcash), label: "GCash" }, maya: { ...P(pay.maya), label: "Maya" } } };
  const flavorGroup = {}; for (const f of flavors) if (b.flavorGroup && ["hf", "sf"].includes(b.flavorGroup[f])) flavorGroup[f] = b.flavorGroup[f];
  return { rev: N(b.rev, 0, 1e6), shop, flavors, flavorGroup, dips, categories, items };
}
// New flavors and dips get their own stock items so usage can be tracked.
async function syncMenuStock(req, clean, upgrade = false) {
  try {
    if (upgrade) await updateInventory(req, (inv) => {
      inv.recipes = inv.recipes || {};
      const has = (id) => inv.items.some((x) => x.id === id);
      /* new R3 uses the same rice and packaging as R2 */
      if (!inv.recipes.R3 && inv.recipes.R2) inv.recipes.R3 = JSON.parse(JSON.stringify(inv.recipes.R2));
      /* Barkada box now comes with a 1.5 L Coke */
      const bk = inv.recipes.BK || (inv.recipes.BK = { all: [], takeout: [] });
      if (has("coke-15") && !(bk.all || []).some((x) => x.ing === "coke-15")) (bk.all = bk.all || []).push({ ing: "coke-15", amt: 1 });
      /* churros went from 4 to 8 pieces */
      const ch = ((inv.recipes.A3 || {}).all || []).find((x) => x.ing === "churros"); if (ch && ch.amt === 4) ch.amt = 8;
    });
    await updateInventory(req, (inv) => {
            const has = (id) => inv.items.some((x) => x.id === id);
            const offF = new Set(inv.noFlavor || []), offD = new Set(inv.noDip || []); /* flavors and dips the owner removed from stock tracking */
            for (const f of clean.flavors) if (f !== "Original" && !inv.flavors[f] && !offF.has(f)) { const id = "sauce-" + slug(f); if (!has(id)) inv.items.push({ id, name: f + " sauce", group: "Sauces", unit: "oz", qty: 0, low: 16, full: 64, tracked: false }); inv.flavors[f] = { ing: id, amt: 0.25 }; }
            for (const [d] of clean.dips) if (!inv.dips[d] && !offD.has(d)) { const id = "dip-" + slug(d); if (!has(id)) inv.items.push({ id, name: d + " dip", group: "Dips", unit: "oz", qty: 0, low: 16, full: 64, tracked: false }); inv.dips[d] = { ing: id, amt: 1 }; }
          });
  } catch (e) { console.error("menu->stock", e); }
}
// Items, flavors and dips that can't be made because a stock item ran out.
async function stockOuts(menu) {
  const inv = await getStore({ name: "shop", consistency: "strong" }).get("inventory", { type: "json" });
  const res = { items: {}, flavors: [], dips: [] };
  if (!inv) return res;
  const out = new Set(inv.items.filter((i) => i.qty <= 0 && i.tracked !== false).map((i) => i.id));
  if (!out.size) return res;
  for (const it of menu.items) {
    const uses = [...((inv.recipes[it.id] || {}).all || []).map((x) => x.ing), ...(it.pcs ? (inv.perPiece || []).map((x) => x.ing) : [])];
    if (uses.some((u) => out.has(u))) res.items[it.id] = true;
  }
  res.flavors = Object.entries(inv.flavors || {}).filter(([, v]) => out.has(v.ing)).map(([f]) => f);
  res.dips = Object.entries(inv.dips || {}).filter(([, v]) => out.has(v.ing)).map(([d]) => d);
  return res;
}
let POP = null;
async function popular(today) {
  if (POP && Date.now() - POP.at < 10 * 60_000) return POP;
  const st = getStore({ name: "shop", consistency: "strong" });
  const saved = await st.get("popular", { type: "json" });
  if (saved && Date.now() - saved.at < 10 * 60_000) return (POP = saved);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const sums = await Promise.all(days.map((d) => daySummary(d, today)));
  const week = {};
  sums.forEach((s) => Object.entries(s.items).forEach(([id, v]) => (week[id] = (week[id] || 0) + v.q)));
  const best = Object.entries(week).filter(([, q]) => q >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  const t = Object.entries(sums[0].items).filter(([, v]) => v.q >= 3).sort((a, b) => b[1].q - a[1].q)[0];
  POP = { at: Date.now(), best, today: t ? t[0] : null };
  await st.setJSON("popular", POP);
  return POP;
}

const DEFAULT_REWARDS = { on: true, needed: 10, minSpend: 150, value: 175 };
async function getSettings() {
  const s = (await shop().get("settings", { type: "json" })) || {};
  return { accepting: s.accepting !== false, soldOut: s.soldOut || {}, photos: s.photos || {}, promo: s.promo || "", wait: s.wait || 0, rewards: { ...DEFAULT_REWARDS, ...(s.rewards || {}) }, vat: !!s.vat, biz: s.biz || {}, tables: !!s.tables };
}
const normPhone = (p) => { const d = String(p || "").replace(/[^\d]/g, ""); if (/^639\d{9}$/.test(d)) return "0" + d.slice(2); return /^09\d{9}$/.test(d) ? d : ""; };
const hourOf = (t) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date(t))) % 24;
// Read-modify-write of a JSON blob, retried if someone else saved in between.
async function casJSON(store, key, fn, init) {
  for (let i = 0; i < 8; i++) {
    const cur = await store.getWithMetadata(key, { type: "json" });
    const data = structuredClone(cur ? cur.data : init);
    const out = await fn(data);
    if (out === false) return { data: cur ? cur.data : init, skipped: true };
    const res = cur ? await store.setJSON(key, data, { onlyIfMatch: cur.etag }) : await store.setJSON(key, data, { onlyIfNew: true });
    if (res.modified) return { data, out };
  }
  throw new Error("busy: " + key);
}

const passHash = (role, p) => createHash("sha256").update(`ut-role:${role}:${p}`).digest("hex");
/* which passcode was used: OWNER_PASS (Cloudflare secret) = owner; the kitchen and cashier passcodes are set by the owner */
async function roleOf(req) {
  const own = ownerCheck(req);
  if (own === "setup") return "setup";
  if (own) return "owner";
  const got = req.headers.get("x-owner-pass") || ""; if (!got) return null;
  const d = (await shop().get("passes", { type: "json" })) || {};
  for (const k of ["cashier", "kitchen"]) if (d[k]) { try { if (timingSafeEqual(Buffer.from(d[k]), Buffer.from(passHash(k, got)))) return k; } catch (e) {} }
  return null;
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
const publicView = (o) => ({ id: o.id, no: o.no, status: o.status, paid: o.paid, payRef: o.payRef || "", pay: o.pay, total: o.total, discount: o.discount || 0, stamped: !!o.stamped, rated: !!o.rating, hold: !!o.hold && o.status !== "cancelled", expired: !!o.expired, holdUntil: o.hold ? o.at + HOLD_MIN * 60000 : 0, parentNo: o.parentNo || "" });
/* a website pick-up order nobody paid for: cancelled once HOLD_MIN minutes pass without a reference number */
async function expireHeld(o, key) {
  if (!o || !o.hold || o.payRef || o.paid || o.status !== "new" || Date.now() - o.at < HOLD_MIN * 60000) return false;
  o.status = "cancelled"; o.expired = true; o.updated = Date.now();
  if (o.discount && !o.rewardBack) { o.rewardBack = true; try { await giveRewardBack(o); } catch (e) { console.error("reward", e); } }
  await orders().setJSON(key, o);
  return true;
}

/* ---------- live updates ----------
   Every change to orders or table requests bumps a tiny per-day version (screens can check it cheaply)
   and, when the ABLY_API_KEY secret is set in Cloudflare, sends a "changed" signal through Ably so open screens refresh at once.
   Only the signal goes through Ably, never order details. */
const ABLY_DEFAULT = "https://main.realtime.ably.net";
const ablyHost = () => env("ABLY_HOST") || ABLY_DEFAULT; /* ABLY_HOST only for testing */
const rtPrefix = () => (env("ABLY_CHANNEL_PREFIX") || "ut").replace(/[^\w-]/g, "").slice(0, 20) || "ut";
const ablyAuth = () => { const k = env("ABLY_API_KEY") || ""; return /^[\w-]+\.[\w-]+:\S+$/.test(k) ? "Basic " + Buffer.from(k).toString("base64") : ""; };
/* Staff screens (owner, cashier, kitchen) keep a WebSocket open to the Durable Object (worker/index.mjs).
   Each change pushes a tiny {day, v} signal to all of them, so they reload the order list only when something changed. */
let NOTIFY = () => {};
export const onChange = (fn) => { NOTIFY = fn; };
const live = () => getStore({ name: "live" });
/* one-time ticket (60 s) so a screen that passed the passcode check can open the WebSocket */
async function staffTicket(role) {
  const st = live(), now = Date.now(), t = randomUUID().replace(/-/g, "");
  for (const { key } of (await st.list({ prefix: "t/" })).blobs) { const x = await st.get(key, { type: "json" }); if (!x || x.exp < now) await st.delete(key); }
  await st.setJSON(`t/${t}`, { role, exp: now + 60_000 });
  return { mode: "ws", url: `/api/live?t=${t}` };
}
export async function useTicket(t) {
  if (!/^[0-9a-f]{32}$/.test(t || "")) return null;
  const st = live(), x = await st.get(`t/${t}`, { type: "json" });
  if (!x) return null;
  await st.delete(`t/${t}`);
  return x.exp >= Date.now() ? x.role : null;
}
async function changed(day, orderId) {
  const v = Date.now();
  try { await shop().setJSON(`ver/${day}`, { v }); } catch (e) { console.error("ver", e); }
  try { NOTIFY({ day, v }); } catch (e) { console.error("notify", e); }
  const auth = ablyAuth(); if (!auth) return v;
  const chans = [`${rtPrefix()}-orders`, ...(orderId ? [`${rtPrefix()}-order-${orderId}`] : [])];
  await Promise.all(chans.map((ch) => fetch(`${ablyHost()}/channels/${encodeURIComponent(ch)}/messages`, { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ name: "changed", data: String(v) }), signal: AbortSignal.timeout(2500) })
    .then((r) => { if (!r.ok) console.error("ably publish", r.status); }).catch((e) => console.error("ably publish", e.message))));
  return v;
}
/* a short-lived Ably token that can only LISTEN on one channel */
async function rtToken(channel, ttlMs) {
  const auth = ablyAuth(), key = env("ABLY_API_KEY") || ""; if (!auth) return { mode: "poll" };
  try {
    const keyName = key.split(":")[0];
    const r = await fetch(`${ablyHost()}/keys/${encodeURIComponent(keyName)}/requestToken`, { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ keyName, ttl: ttlMs, capability: JSON.stringify({ [channel]: ["subscribe"] }), timestamp: Date.now() }), signal: AbortSignal.timeout(4000) });
    if (!r.ok) { console.error("ably token", r.status); return { mode: "poll", retry: r.status >= 500 || r.status === 429 }; }
    const t = await r.json();
    return { mode: "ably", url: `${ablyHost()}/sse`, channel, token: t.token, expires: t.expires };
  } catch (e) { console.error("ably token", e.message); return { mode: "poll", retry: true }; } /* Ably unreachable for now: screens check instead and try again later */
}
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

/* Add-on: a customer adds items to an order that's still open. It becomes its own small order (#012-2, #012-3 …)
   with its own payment, linked to the first one, so the kitchen gets a separate ticket and the cashier sees the whole bill. */
const OPEN = ["new", "prep", "ready"];
const realName = (n) => /\p{L}[^\p{L}]*\p{L}/u.test(n || "");
const niceDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
async function createOrder(req, counter = false, parentKey = null) {
  const settings = await getSettings();
  if (!settings.accepting && !counter) return bad("closed", 409); /* the cashier can still take counter orders when online ordering is paused */
  const b = await req.json().catch(() => null);
  if (!b) return bad("bad_request");
  let parent = null;
  if (parentKey) {
    parent = await orders().get(parentKey, { type: "json" });
    if (!parent || parent.parent) return bad("not_found", 404);
    if (!OPEN.includes(parent.status)) return bad("not_open", 409);
  }
  const menu = await getMenu(req);
  const items = Object.fromEntries(menu.items.map((i) => [i.id, i]));
  const allDips = menu.dips.map((d) => d[0]);
  const outs = await stockOuts(menu);

  const mode = parent ? parent.mode : b.mode === "takeout" ? "takeout" : "dine";
  const table = parent ? parent.table || "" : str(b.table, 6).replace(/[^\w-]/g, "");
  const name = parent ? parent.name : str(b.name, 40); /* a real name is needed so staff can call it out, also at the counter */
  if (!parent && mode === "dine" && settings.tables && !table && !counter) return bad("table"); /* only when table numbers are switched on */
  if (!parent && !realName(name)) return bad("name"); /* at least 2 letters: a dot or one letter can't be called out */
  const phone = parent ? parent.phone || "" : str(b.phone, 20);
  if (!parent && phone && !/^(\+?63|0)9\d{9}$/.test(phone.replace(/[\s-]/g, ""))) return bad("phone");
  const pay = PAYS[b.pay] ? b.pay : null;
  if (!pay) return bad("pay");
  const online = !counter && mode === "takeout"; /* website pick-up: pay online first */
  if (online && pay === "counter") return bad("pay_online");
  if (online && !(((menu.shop || {}).pay || {})[pay] || {}).number) return bad("pay_setup");
  let time = str(b.time, 30) || "ASAP";
  /* pick-up on a later day: the customer picks the date (up to 30 days ahead) and the time */
  let pickDay = "";
  const today = manilaDay(), wantDay = str(b.date, 10);
  if (!parent && online && /^\d{4}-\d{2}-\d{2}$/.test(wantDay) && wantDay > today) {
    if (daysBetween(today, wantDay) > 30) return bad("date");
    pickDay = wantDay;
    if (time === "ASAP") time = "any time";
  }
  const note = str(b.note, 200);
  if (!Array.isArray(b.lines) || !b.lines.length || b.lines.length > 40) return bad("lines");

  const lines = [];
  let total = 0;
  for (const l of b.lines) {
    const it = items[l?.id];
    if (!it) return bad("item");
    if (settings.soldOut[it.id] || outs.items[it.id] || it.hidden) return bad("sold_out", 409);
    const qty = l.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) return bad("qty");
    let fl = [];
    if (it.fl) {
      fl = Array.isArray(l.fl) ? l.fl.filter((f) => menu.flavors.includes(f) && (!it.flSet || (menu.flavorGroup || {})[f] === it.flSet)) : [];
      if (fl.length !== it.fl || new Set(fl).size !== fl.length) return bad("flavors");
      if (fl.some((f) => outs.flavors.includes(f))) return bad("sold_out", 409);
    }
    const dp = {};
    if (it.dp) {
      const allowed = it.dipList || allDips;
      let sum = 0;
      for (const [k, v] of Object.entries(l.dp || {})) {
        if (!allowed.includes(k) || !Number.isInteger(v) || v < 1) return bad("dips");
        if (outs.dips.includes(k)) return bad("sold_out", 409);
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

  // Stamp-card reward: reserve it now, give it back if the order is cancelled.
  let discount = 0;
  const cphone = normPhone(phone);
  if (b.useReward && !parent) {
    const rw = settings.rewards;
    if (!rw.on || !cphone) return bad("no_reward");
    const r = await casJSON(shop(), "customers", (d) => { const c = d.map[cphone]; if (!c || c.rewards < 1) return false; c.rewards--; c.redeemed = (c.redeemed || 0) + 1; }, { map: {} });
    if (r.skipped) return bad("no_reward");
    discount = Math.min(rw.value, total);
  }
  const subtotal = total;
  total = subtotal - discount;
  const day = parent ? parentKey.slice(0, 10) : manilaDay();
  const uuid = randomUUID();
  const id = `${day}_${uuid}`;
  let no, sameAs = [];
  if (parent) {
    /* reserve the add-on's place on the first order (safe if two add-ons arrive at once) */
    const r = await casJSON(orders(), parentKey, (d) => { if (!d || !OPEN.includes(d.status)) return false; d.addons = [...(d.addons || []), id]; d.updated = Date.now(); });
    if (r.skipped) return bad("not_open", 409);
    no = `${parent.no}-${r.data.addons.length + 1}`;
  } else {
    no = String(await nextNumber(day)).padStart(3, "0");
    /* the same customer already has an open order today: flag it so the cashier can check it isn't a double order */
    const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
    for (const x of await listDay(day)) {
      if (x.parent || !OPEN.includes(x.status) || x.id === id) continue;
      if (cphone && normPhone(x.phone) === cphone) sameAs.push({ no: x.no, by: "phone" });
      else if (norm(x.name) && norm(x.name) === norm(name)) sameAs.push({ no: x.no, by: "name" });
    }
  }
  const order = {
    id, no, at: Date.now(), status: "new", paid: false, payRef: "",
    mode, modeL: mode === "dine" ? "Dine-in" : "Take-out", table: mode === "dine" ? table : "",
    when: parent ? parent.when : mode === "dine" ? (table ? `Table ${table}` : "Dine-in") : counter ? "Counter" : `Pick up ${pickDay ? niceDay(pickDay) + ", " : ""}${time}`, name, phone, pay, payL: PAYS[pay], note, lines, subtotal, discount, total,
    ...(counter ? { src: "counter" } : {}),
    ...(pickDay ? { pickDay } : {}),
    ...(online ? { online: true, hold: true } : {}),
    ...(parent ? { parent: parent.id, parentNo: parent.no } : {}),
    ...(sameAs.length ? { sameAs: sameAs.slice(0, 5) } : {}),
  };
  await orders().setJSON(`${day}/${uuid}`, order);
  await changed(day, order.id);
  if (pickDay) {
    /* remembered so the order also shows on the kitchen board on its pick-up day */
    try { await casJSON(shop(), "advance", (d) => { d.list = d.list.filter((x) => x.day >= day); d.list.push({ day: pickDay, key: `${day}/${uuid}` }); }, { list: [] }); await changed(pickDay); } catch (e) { console.error("advance", e); }
  }
  return json(order, 201);
}




// ---------------- customers & stamp card ----------------
async function customerApply(o, sign, rw) {
  const p = normPhone(o.phone);
  if (!p) return;
  await casJSON(shop(), "customers", (d) => {
    const c = d.map[p] || (d.map[p] = { phone: p, name: o.name, first: o.at, last: o.at, orders: 0, spent: 0, items: {}, stamps: 0, rewards: 0, redeemed: 0 });
    if (sign > 0) { c.name = o.name; c.first = Math.min(c.first || o.at, o.at); c.last = Math.max(c.last || 0, o.at); }
    if (!o.parent) c.orders = Math.max(0, c.orders + sign);
    c.spent = Math.max(0, Math.round((c.spent + sign * o.total) * 100) / 100);
    for (const l of o.lines || []) c.items[l.id] = Math.max(0, (c.items[l.id] || 0) + sign * l.qty);
    if (o.stamped) {
      if (sign > 0) { c.stamps++; while (c.stamps >= rw.needed) { c.stamps -= rw.needed; c.rewards++; } }
      else { c.stamps--; if (c.stamps < 0) { if (c.rewards > 0) { c.rewards--; c.stamps += rw.needed; } else c.stamps = 0; } }
    }
  }, { map: {} });
}
async function giveRewardBack(o) {
  const p = normPhone(o.phone); if (!p) return;
  await casJSON(shop(), "customers", (d) => { const c = d.map[p]; if (!c) return false; c.rewards++; c.redeemed = Math.max(0, (c.redeemed || 0) - 1); }, { map: {} });
}

// ---------------- sales summaries ----------------
async function listDay(day) {
  const st = orders();
  const { blobs } = await st.list({ prefix: `${day}/` });
  const list = (await Promise.all(blobs.map((x) => st.get(x.key, { type: "json" })))).filter(Boolean);
  let expired = 0;
  for (const o of list) if (o.hold && (await expireHeld(o, keyFor(o.id)))) expired++;
  if (expired) await changed(day);
  return list;
}
function summarize(list) {
  const pay = () => ({ n: 0, s: 0, paid: 0 });
  const s = { orders: 0, cancelled: 0, sales: 0, discount: 0, unpaid: 0, pay: { counter: pay(), gcash: pay(), maya: pay() }, mode: { dine: { n: 0, s: 0 }, takeout: { n: 0, s: 0 } }, hours: Array.from({ length: 24 }, () => ({ n: 0, s: 0 })), items: {}, phones: [], tables: {} };
  for (const o of list) {
    if (o.status === "cancelled") { s.cancelled++; continue; }
    if (o.hold) { s.held = (s.held || 0) + 1; continue; } /* not a sale until the payment is confirmed */
    if (!o.parent) s.orders++; /* an add-on is part of the first order, not a new one */
    s.sales += o.total; s.discount += o.discount || 0;
    if (o.sp) { s.sp = s.sp || { n: 0, disc: 0, vatEx: 0 }; s.sp.n++; s.sp.disc += o.sp.disc; s.sp.vatEx += o.sp.vatEx; }
    const p = s.pay[o.pay] || (s.pay[o.pay] = pay()); p.n++; p.s += o.total; if (o.paid) p.paid += o.total; else s.unpaid += o.total;
    if (o.paid) { const v = o.paidVia || (o.pay === "counter" ? "cash" : o.pay); s.via = s.via || {}; s.via[v] = (s.via[v] || 0) + o.total; }
    if (s.mode[o.mode]) { s.mode[o.mode].n++; s.mode[o.mode].s += o.total; }
    const h = s.hours[hourOf(o.at)]; h.n++; h.s += o.total;
    if (o.table) s.tables[o.table] = (s.tables[o.table] || 0) + 1;
    for (const l of o.lines || []) { const it = s.items[l.id] || (s.items[l.id] = { q: 0, r: 0 }); it.q += l.qty; it.r += l.t; }
    const ph = normPhone(o.phone); if (ph && !s.phones.includes(ph)) s.phones.push(ph);
  }
  return s;
}
async function daySummary(day, today) {
  if (day === today) return summarize(await listDay(day));
  const st = orders();
  const cached = await st.get(`summary/${day}`, { type: "json" });
  if (cached) return cached;
  const sm = summarize(await listDay(day));
  if (day < today) await st.setJSON(`summary/${day}`, sm);
  return sm;
}
const addDays = (day, n) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5);
const EXP_CATS = ["Ingredients", "Packaging", "Rent", "Utilities", "Salaries", "Gas / LPG", "Equipment", "Marketing", "Other"];
const EXP_SUPS = ["ISECO", "Savemore"];
const expensesInRange = (list, from, to) => list.filter((e) => e.date >= from && e.date <= to);
/* the owner can change the expense categories and the supplier buttons; new suppliers typed in are added to the buttons */
async function expCfg() {
  const c = (await shop().get("expense-config", { type: "json" })) || {};
  return { cats: Array.isArray(c.cats) && c.cats.length ? c.cats : EXP_CATS, sups: Array.isArray(c.sups) ? c.sups : EXP_SUPS };
}
const pickCat = (cfg, c) => (cfg.cats.includes(c) ? c : cfg.cats.includes("Other") ? "Other" : cfg.cats[cfg.cats.length - 1]);
const cleanList = (a, max, len) => { const seen = new Set(); return (Array.isArray(a) ? a : []).map((x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, len)).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, max); };
/* supplier as typed: use the saved spelling if it's already a button, otherwise add it as a new button */
async function pickSup(cfg, v) {
  const sup = str(v, 40).replace(/\s+/g, " ");
  if (!sup) return "";
  const known = cfg.sups.find((x) => x.toLowerCase() === sup.toLowerCase());
  if (known) return known;
  await casJSON(shop(), "expense-config", (d) => { const l = Array.isArray(d.sups) ? d.sups : EXP_SUPS.slice(); if (l.some((x) => x.toLowerCase() === sup.toLowerCase())) return false; d.sups = [...l, sup].slice(-60); }, {});
  return sup;
}
/* receipt photo sent as a data URL (already shrunk on the phone) */
function receiptBuf(data) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data || ""); if (!m) return { err: "bad_image" };
  const buf = Buffer.from(m[2], "base64"); if (buf.length > 900_000) return { err: "too_big" };
  return { type: m[1], data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
}
const saveReceipt = (id, r) => shop().set(`exp-photo/${id}`, r.data, { metadata: { type: r.type } });
async function receiptResp(id) {
  const r = await shop().getWithMetadata(`exp-photo/${str(id, 20)}`, { type: "arrayBuffer" });
  if (!r) return new Response("Not found", { status: 404 });
  return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "private, max-age=86400" } });
}

// ---------------- stock / inventory ----------------
/* prices (what each item and each sauce batch costs) are for the owner only */
const invFor = (inv, role) => (role === "owner" ? inv : { ...inv, items: inv.items.map(({ cost, ...x }) => x) });
const batchFor = (x, role) => (role === "owner" ? x : { ...x, cost: undefined, ings: x.ings.map(({ cost, ...y }) => y) });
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
    R3: r([u("rice", 150)], [u("rice-box", 1), u("utensils", 1)]),
    C1: r([u("fries", 100), u("flock-box", 1)], [u("utensils", 1)]),
    C2: r([u("mac", 120), u("mac-tray", 1), u("flock-box", 1)], [u("utensils", 1)]),
    C3: r([u("fries", 100), u("mac", 120), u("mac-tray", 1), u("flock-box", 1)], [u("utensils", 1)]),
    B1: r([u("box-small", 1)]), B2: r([u("box-large", 1)]), B3: r([u("box-large", 1)]), BK: r([u("box-barkada", 1), u("coke-15", 1)]),
    A1: r([u("fries", 200), u("cajun", 5), u("fry-cup", 1)]),
    A2: r([u("fries", 200), u("cheese-sauce", 2), u("fry-cup", 1)]),
    A3: r([u("churros", 8)]),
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
    if (res.modified) break;
  }
  // Full history per month (the list above only keeps the latest 300 for the Stock tab), used for the monthly download.
  const byMonth = {};
  for (const e of entries) { const m = manilaDay(e.at).slice(0, 7); (byMonth[m] = byMonth[m] || []).push(e); }
  for (const [m, list] of Object.entries(byMonth)) {
    try { await casJSON(st, `stockmonth/${m}`, (d) => { d.log.push(...list); }, { log: [] }); } catch (e) { console.error("stocklog month", e); }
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
    for (const [d, n] of Object.entries(l.dp || {})) { const s = inv.dips[d]; if (s) add(s.ing, (it.dipOz || s.amt) * n * q); add(inv.dipCup, n * q); }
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

export async function handle(req) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  try {
    // ----- public -----
    if (parts[0] === "state" && method === "GET") {
      const [sets, menu] = await Promise.all([getSettings(), getMenu(req)]);
      const outs = await stockOuts(menu);
      let pop = { best: [], today: null };
      try { pop = await popular(manilaDay()); } catch (e) { console.error("popular", e); }
      return json({ ...sets, autoSoldOut: outs.items, outFlavors: outs.flavors, outDips: outs.dips, popular: { best: pop.best, today: pop.today } });
    }
    if (parts[0] === "menu" && method === "GET") return json(await getMenu(req));

    if (parts[0] === "photo" && parts[1] && method === "GET") {
      const r = await shop().getWithMetadata(`photo/${parts[1]}`, { type: "arrayBuffer" });
      if (!r) return new Response("Not found", { status: 404 });
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }

    if (parts[0] === "orders" && !parts[1] && method === "POST") return await createOrder(req);

    if (parts[0] === "card" && method === "GET") {
      const p = normPhone(url.searchParams.get("phone")); if (!p) return bad("phone");
      const sets = await getSettings();
      const d = (await shop().get("customers", { type: "json" })) || { map: {} };
      const c = d.map[p];
      return json({ rewards: sets.rewards, stamps: c ? c.stamps : 0, available: c ? c.rewards : 0, known: !!c });
    }

    if (parts[0] === "requests" && method === "POST") {
      const b = await req.json().catch(() => ({}));
      const table = str(b.table, 6).replace(/[^\w-]/g, ""), type = ["water", "utensils", "tissue", "bill", "staff"].includes(b.type) ? b.type : null;
      if (!table || !type) return bad("bad_request");
      const day = manilaDay(), now = Date.now();
      await casJSON(shop(), `requests/${day}`, (d) => {
        if (d.list.some((r) => !r.done && r.table === table && r.type === type && now - r.at < 60000)) return false;
        d.list.push({ id: randomUUID().slice(0, 8), at: now, table, type, note: str(b.note, 80), done: false });
        if (d.list.length > 400) d.list = d.list.slice(-400);
      }, { list: [] });
      await changed(day);
      return json({ ok: true }, 201);
    }

    if (parts[0] === "orders" && parts[1] && !["admin"].includes(parts[1])) {
      const key = keyFor(parts[1]);
      if (!key) return bad("not_found", 404);
      const st = orders();
      const o = await st.get(key, { type: "json" });
      if (!o) return bad("not_found", 404);
      if (await expireHeld(o, key)) await changed(key.slice(0, 10), o.id);
      if (!parts[2] && method === "GET") {
        const v = publicView(o);
        if (o.addons && o.addons.length) {
          v.addons = [];
          for (const aid of o.addons) {
            const ak = keyFor(aid), a = ak && (await st.get(ak, { type: "json" }));
            if (!a) continue;
            if (await expireHeld(a, ak)) await changed(ak.slice(0, 10), a.id);
            v.addons.push({ ...publicView(a), lines: (a.lines || []).map((l) => ({ qty: l.qty, n: l.n, t: l.t, o: l.o })) });
          }
        }
        return json(v);
      }
      if (parts[2] === "addon" && method === "POST") return await createOrder(req, false, key);
      if (parts[2] === "rt" && method === "GET") return json(o.status === "done" || o.status === "cancelled" ? { mode: "poll" } : await rtToken(`${rtPrefix()}-order-${o.id}`, 3 * 3600e3));
      if (parts[2] === "feedback" && method === "POST") {
        if (o.status !== "done" || o.rating) return bad("not_allowed");
        const b = await req.json().catch(() => ({}));
        const stars = parseInt(b.stars);
        if (!(stars >= 1 && stars <= 5)) return bad("stars");
        o.rating = { stars, comment: str(b.comment, 300), at: Date.now() };
        await st.setJSON(key, o);
        await casJSON(shop(), "feedback", (d) => { d.list.unshift({ at: o.rating.at, day: key.slice(0, 10), no: o.no, name: o.name, table: o.table, stars, comment: o.rating.comment }); d.list = d.list.slice(0, 1000); }, { list: [] });
        return json(publicView(o));
      }
      if (parts[2] === "payref" && method === "POST") {
        if (o.paid || o.pay === "counter" || o.status === "cancelled") return bad("not_allowed");
        const b = await req.json().catch(() => ({}));
        const ref = str(b.ref, 40);
        if (ref.length < 4) return bad("bad_ref");
        /* one reference number = one payment: refuse a reference already used on another order (an old or copied receipt) */
        const normRef = ref.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (normRef.length < 4) return bad("bad_ref");
        let usedBy = null;
        await casJSON(shop(), "payrefs", (d) => {
          const prev = d.map[normRef]; if (prev && prev !== o.id) { usedBy = prev; return false; }
          d.map[normRef] = o.id;
          const ks = Object.keys(d.map); if (ks.length > 20000) for (const k of ks.slice(0, ks.length - 20000)) delete d.map[k];
        }, { map: {} });
        if (usedBy) return bad("ref_used", 409);
        o.payRef = ref;
        o.updated = Date.now();
        await st.setJSON(key, o);
        await changed(key.slice(0, 10), o.id);
        return json(publicView(o));
      }
    }

    // ----- owner -----
    if (parts[0] === "admin") {
      const role = await roleOf(req);
      if (role === "setup") return bad("setup", 503);
      if (!role) {
        await new Promise((r) => setTimeout(r, 1200));
        return bad("unauthorized", 401);
      }
      if (parts[1] === "check") return json({ ok: true, role });
      /* what the kitchen and cashier passcodes may do; the owner passcode can do everything */
      if (role !== "owner") {
        const p1 = parts[1], allowed =
          (p1 === "orders" && (method === "GET" || method === "PATCH")) ||
          ((p1 === "rt" || p1 === "orders-ver") && method === "GET") ||
          (role === "cashier" && p1 === "orders" && !parts[2] && method === "POST") ||
          (role === "cashier" && (p1 === "cash" || p1 === "declare")) ||
          (p1 === "requests" && method === "PATCH") ||
          (p1 === "clock" && method === "POST") || (p1 === "staff" && !parts[2] && method === "GET") ||
          (role === "cashier" && ((p1 === "stock" && !parts[2] && method === "GET") || (p1 === "stock" && parts[2] === "adjust" && method === "POST") || (p1 === "stock" && parts[2] === "batch" && method === "POST") || (p1 === "settings" && method === "PUT")));
        if (!allowed) return bad("forbidden", 403);
        if (role === "kitchen" && p1 === "orders" && method === "PATCH") {
          const peek = await req.clone().json().catch(() => ({}));
          if (Object.keys(peek).some((k) => k !== "status")) return bad("forbidden", 403); /* kitchen can only move orders along */
        }
        if (role === "cashier" && p1 === "settings") {
          const peek = await req.clone().json().catch(() => ({}));
          if (Object.keys(peek).some((k) => !["soldOut", "accepting"].includes(k))) return bad("forbidden", 403);
        }
      }
      /* owner sets the kitchen and cashier passcodes */
      if (parts[1] === "passes" && method === "GET") { const d = (await shop().get("passes", { type: "json" })) || {}; return json({ kitchen: !!d.kitchen, cashier: !!d.cashier }); }
      if (parts[1] === "passes" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        for (const k of ["kitchen", "cashier"]) if (b[k] !== undefined && b[k] !== "" && (typeof b[k] !== "string" || b[k].length < 4 || b[k].length > 40)) return bad("pass_format");
        const r2 = await casJSON(shop(), "passes", (d) => { for (const k of ["kitchen", "cashier"]) { if (b[k] === "") delete d[k]; else if (b[k]) d[k] = passHash(k, b[k]); } }, {});
        return json({ kitchen: !!r2.data.kitchen, cashier: !!r2.data.cashier });
      }

      if (parts[1] === "orders" && !parts[2] && method === "POST") return await createOrder(req, true); /* order taken at the counter */
      /* live updates: listen-only token for staff screens, and the cheap "has anything changed?" check */
      if (parts[1] === "rt" && method === "GET") return json(await staffTicket(role));
      if (parts[1] === "orders-ver" && method === "GET") {
        const q = url.searchParams.get("day") || "", day = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : manilaDay();
        const d = await shop().get(`ver/${day}`, { type: "json" });
        return json({ day, v: (d && d.v) || 0 });
      }
      if (parts[1] === "orders" && !parts[2] && method === "GET") {
        const q = url.searchParams.get("day") || "";
        const day = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : manilaDay();
        let list = await listDay(day);
        /* advance pick-up orders placed on an earlier day for this day */
        const adv = await shop().get("advance", { type: "json" });
        const more = ((adv && adv.list) || []).filter((x) => x.day === day && !x.key.startsWith(day + "/"));
        if (more.length) list = list.concat((await Promise.all(more.map((x) => orders().get(x.key, { type: "json" })))).filter((o) => o && !list.some((y) => y.id === o.id)));
        if (role === "kitchen") list = list.filter((o) => !o.hold); /* the kitchen only sees pick-up orders once they're paid */
        list.sort((a, b) => b.at - a.at);
        const rq = await shop().get(`requests/${day}`, { type: "json" });
        return json({ day, orders: list, requests: ((rq && rq.list) || []).filter((r) => !r.done) });
      }

      if (parts[1] === "orders" && parts[2] && method === "PATCH") {
        const key = keyFor(parts[2]);
        if (!key) return bad("not_found", 404);
        const st = orders();
        const o = await st.get(key, { type: "json" });
        if (!o) return bad("not_found", 404);
        const b = await req.json().catch(() => ({}));
        if (o.hold && role === "kitchen") return bad("not_found", 404);
        /* a pick-up order waiting for its GCash/Maya payment can't be started until the payment is confirmed */
        if (o.hold && b.paid !== true && ["prep", "ready", "done"].includes(b.status)) return bad("not_confirmed", 409);
        const wasReady = o.status === "ready";
        if (STATUSES.includes(b.status)) o.status = b.status;
        const becameReady = o.status === "ready" && !wasReady;
        if (becameReady) o.readyAt = Date.now();
        if (typeof b.paid === "boolean") {
          if (b.paid && b.sp && ["senior", "pwd"].includes(b.sp.type) && !o.sp) {
            // Senior citizen / PWD: 20% off their share, plus no 12% VAT on that share if the shop is VAT-registered.
            const idNo = str(b.sp.idNo, 30); if (!idNo) return bad("sp_id");
            const r2 = (x) => Math.round(x * 100) / 100, int = (v, lo, hi) => Math.max(lo, Math.min(hi, parseInt(v) || lo));
            const diners = int(b.sp.diners, 1, 50), count = int(b.sp.count, 1, diners), vat = !!(await getSettings()).vat;
            const base = o.total, share = (base * count) / diners, net = vat ? share / 1.12 : share;
            const vatEx = r2(vat ? share - net : 0), d20 = r2(net * 0.2), disc = r2(vatEx + d20);
            o.sp = { type: b.sp.type, idNo, name: str(b.sp.name, 60), diners, count, base: r2(base), share: r2(share), vat, vatEx, d20, disc };
            o.total = r2(base - disc);
          }
          if (!b.paid && o.sp) { o.total = o.sp.base; delete o.sp; }
          o.paid = b.paid;
          if (b.paid && o.hold) { delete o.hold; o.confirmedAt = Date.now(); } /* payment checked: now it goes to the kitchen */
          if (!b.paid && o.online && o.status === "new" && !o.hold) { o.hold = true; delete o.confirmedAt; } /* payment turned out wrong: back to waiting */
          if (b.paid) {
            o.paidAt = Date.now();
            // running receipt number, kept if the order is marked unpaid and paid again
            if (!o.rcptNo) { try { const c = await casJSON(shop(), "receiptno", (d) => { d.n++; }, { n: 0 }); o.rcptNo = c.data.n; } catch (e) { console.error("receiptno", e); } }
            if (["cash", "card", "qrph", "gcash", "maya"].includes(b.paidVia)) o.paidVia = b.paidVia;
            const num = (v) => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x < 1e7 ? Math.round(x * 100) / 100 : undefined; };
            if (o.paidVia === "cash") { o.cashIn = num(b.cashIn) ?? o.total; o.change = Math.max(0, Math.round((o.cashIn - o.total) * 100) / 100); } else { delete o.cashIn; delete o.change; }
            if (typeof b.payNote === "string") o.payNote = str(b.payNote, 40);
          } else { delete o.paidVia; delete o.cashIn; delete o.change; delete o.paidAt; }
        }
        o.updated = Date.now();
        // Stock is used when the kitchen starts the order, and put back if a started order is cancelled.
        const sets = await getSettings();
        let stockMove = 0, rewardBack = false;
        if (["prep", "ready", "done"].includes(o.status) && !o.deducted) {
          o.deducted = true; stockMove = 1;
          o.stamped = !!(!o.parent && sets.rewards.on && normPhone(o.phone) && (o.subtotal ?? o.total) >= sets.rewards.minSpend);
        } else if (o.status === "cancelled" && o.deducted) { o.deducted = false; stockMove = -1; }
        if (o.status === "cancelled" && o.discount && !o.rewardBack) { o.rewardBack = true; rewardBack = true; }
        await st.setJSON(key, o);
        if (stockMove) {
          try { await applyUsage(req, o, stockMove, stockMove > 0 ? `Order #${o.no}` : `Cancelled #${o.no}`); } catch (e) { console.error("stock", e); }
          try { await customerApply(o, stockMove, sets.rewards); } catch (e) { console.error("customer", e); }
          if (stockMove < 0) o.stamped = false;
        }
        if (rewardBack) { try { await giveRewardBack(o); } catch (e) { console.error("reward", e); } }
        if (key.slice(0, 10) !== manilaDay()) await st.delete(`summary/${key.slice(0, 10)}`);
        if (stockMove < 0) await st.setJSON(key, o);
        await changed(key.slice(0, 10), o.id);
        if (o.pickDay && o.pickDay !== key.slice(0, 10)) await changed(o.pickDay);
        return json(o);
      }



      if (parts[1] === "requests" && parts[2] && method === "PATCH") {
        const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("day") || "") ? url.searchParams.get("day") : manilaDay();
        await casJSON(shop(), `requests/${day}`, (d) => { const r = d.list.find((x) => x.id === parts[2]); if (!r) return false; r.done = true; }, { list: [] });
        await changed(day);
        return json({ ok: true });
      }

      /* ---------- staff cash declaration: personal money at start/end of shift, with photo ---------- */
      if (parts[1] === "declare") {
        const today = manilaDay(), qd = url.searchParams.get("day") || today;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(qd) || qd > today) return bad("day");
        const key = `declare/${qd}`, INIT = { list: [] };
        const staffDoc = (await shop().get("staff", { type: "json" })) || { list: [] };
        if (parts[2] === "photo" && method === "GET") {
          const r = await shop().getWithMetadata(`declare-photo/${qd}/${str(url.searchParams.get("id"), 20)}`, { type: "arrayBuffer" });
          if (!r) return new Response("Not found", { status: 404 });
          return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "private, no-store" } });
        }
        if (!parts[2] && method === "GET") {
          const d = (await shop().get(key, { type: "json" })) || INIT;
          return json({ day: qd, today, role, list: d.list, staff: staffDoc.list.filter((x) => x.active !== false).map((x) => ({ id: x.id, name: x.name, hasPin: !!x.pin })) });
        }
        if (!parts[2] && method === "POST") {
          if (qd !== today) return bad("day");
          const b = (await req.json().catch(() => null)) || {};
          const amt = Math.round(Number(b.amt) * 100) / 100; if (!Number.isFinite(amt) || amt < 0 || amt > 1e6 || b.amt === "" || b.amt === null) return bad("amount");
          let name = str(b.name, 40), staffId = "", pinOk = false;
          if (b.staffId) {
            const who = staffDoc.list.find((x) => x.id === b.staffId && x.active !== false); if (!who) return bad("not_found", 404);
            name = who.name; staffId = who.id;
            if (who.pin) {
              const fails = (await shop().get("pinfail", { type: "json" })) || {}, f = fails[who.id];
              if (f && f.n >= 5 && Date.now() - f.at < 120000) return bad("locked", 429);
              const h = createHash("sha256").update(`ut-staff:${who.id}:${String(b.pin || "")}`).digest("hex");
              let same = false; try { same = timingSafeEqual(Buffer.from(who.pin), Buffer.from(h)); } catch (e) {}
              if (!same) { fails[who.id] = { n: (f && Date.now() - f.at < 300000 ? f.n : 0) + 1, at: Date.now() }; await shop().setJSON("pinfail", fails); await new Promise((r) => setTimeout(r, 900)); return bad("pin", 401); }
              if (f) { delete fails[who.id]; await shop().setJSON("pinfail", fails); }
              pinOk = true;
            }
          }
          if (!name) return bad("name");
          const id = randomUUID().slice(0, 8);
          let photo = false;
          if (b.photo) {
            const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b.photo); if (!m) return bad("bad_image");
            const buf = Buffer.from(m[2], "base64"); if (buf.length > 900_000) return bad("too_big", 413);
            await shop().set(`declare-photo/${qd}/${id}`, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { metadata: { type: m[1] } });
            photo = true;
          }
          const x = { id, at: Date.now(), name, staffId, pinOk, amt, kind: b.kind === "end" ? "end" : "start", note: str(b.note, 120), photo, by: role };
          const r = await casJSON(shop(), key, (d) => { d.list.push(x); }, INIT);
          return json({ ok: true, item: x, list: r.data.list }, 201);
        }
        if (parts[2] && method === "DELETE") {
          if (role !== "owner") return forbidden();
          let found = false;
          const r = await casJSON(shop(), key, (d) => { const x = d.list.find((y) => y.id === parts[2]); if (!x || x.voided) return false; x.voided = { at: Date.now(), reason: str(url.searchParams.get("reason"), 80) }; found = true; }, INIT);
          if (!found) return bad("not_found", 404);
          return json({ ok: true, list: r.data.list });
        }
        return bad("not_found", 404);
      }

      /* ---------- cash drawer: opening cash, borrowed cash, closing count ---------- */
      if (parts[1] === "cash") {
        const today = manilaDay(), qd = url.searchParams.get("day") || today;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(qd) || qd > today) return bad("day");
        if (role !== "owner" && method !== "GET" && qd !== today) return forbidden(); /* the cashier works on today only */
        const key = `cash/${qd}`, INIT = { opening: null, closing: null, borrowed: [], log: [] };
        const money = (v) => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n >= 0 && n <= 1e7 ? n : null; };
        const who = (b) => str(b.name, 40) || (role === "owner" ? "Owner" : "Cashier");
        const view = async (doc) => {
          const list = await listDay(qd), cashSales = Math.round(((summarize(list).via || {}).cash || 0) * 100) / 100;
          const out = doc.borrowed.filter((x) => !x.returned).reduce((a, x) => a + x.amt, 0);
          /* things bought with drawer money: saved as expenses, and taken off what should be in the drawer */
          const expenses = ((await shop().get("expenses", { type: "json" })) || { list: [] }).list.filter((e) => e.src === "drawer" && e.date === qd);
          const spent = Math.round(expenses.reduce((a, e) => a + e.amt, 0) * 100) / 100;
          const expected = Math.round(((doc.opening ? doc.opening.amt : 0) + cashSales - out - spent) * 100) / 100;
          return { day: qd, today, role, ...doc, cashSales, borrowedOut: out, borrowedTotal: doc.borrowed.reduce((a, x) => a + x.amt, 0), expenses, spent, ...(await expCfg()), expected, diff: doc.closing ? Math.round((doc.closing.amt - expected) * 100) / 100 : null };
        };
        if (!parts[2] && method === "GET") return json(await view((await shop().get(key, { type: "json" })) || INIT));
        if (parts[2] === "expense" && parts[3] && parts[4] === "photo" && method === "GET") return await receiptResp(parts[3]);
        const b = method === "DELETE" ? {} : (await req.json().catch(() => null)) || {};
        /* expense paid with money from the drawer (buying something right away) */
        if (parts[2] === "expense") {
          const doc = (await shop().get(key, { type: "json" })) || INIT;
          if (doc.closing && role !== "owner") return bad("closed", 409);
          const now = Date.now(), name = who(b);
          let item = null, gone = null;
          if (!parts[3] && method === "POST") {
            const amt = money(b.amt); if (!amt) return bad("amount");
            const desc = str(b.desc, 80); if (!desc) return bad("desc");
            const rc = b.photo ? receiptBuf(b.photo) : null; if (rc && rc.err) return bad(rc.err, rc.err === "too_big" ? 413 : 400);
            const cfg = await expCfg();
            item = { id: randomUUID().slice(0, 8), date: qd, cat: pickCat(cfg, b.cat), sup: await pickSup(cfg, b.sup), desc, amt, status: "paid", due: "", repeat: false, paidAt: now, src: "drawer", by: name, note: str(b.note, 120), photo: !!rc };
            if (rc) await saveReceipt(item.id, rc);
            await casJSON(shop(), "expenses", (d) => { d.list.unshift(item); if (d.list.length > 5000) d.list.length = 5000; }, { list: [] });
          } else if (parts[3] && method === "DELETE") {
            await casJSON(shop(), "expenses", (d) => { const e = d.list.find((x) => x.id === parts[3] && x.src === "drawer" && x.date === qd); if (!e) return false; gone = e; d.list = d.list.filter((x) => x !== e); }, { list: [] });
            if (!gone) return bad("not_found", 404);
            if (gone.photo) await shop().delete(`exp-photo/${gone.id}`);
          } else return bad("not_found", 404);
          const r = await casJSON(shop(), key, (d) => {
            d.log = [...(d.log || []), { at: now, by: role, name, what: item ? `Expense from the drawer: ${item.desc} ${item.amt}` : `Removed expense: ${gone.desc} ${gone.amt}` }].slice(-200);
          }, INIT);
          return json(await view(r.data));
        }
        let err = "";
        const r = await casJSON(shop(), key, async (d) => {
          const now = Date.now(), name = who(b);
          if ((parts[2] === "open" || parts[2] === "close") && method === "POST") {
            const amt = money(b.amt); if (amt === null) { err = "amount"; return false; }
            const k = parts[2] === "open" ? "opening" : "closing";
            if (d.closing && role !== "owner") { err = "closed"; return false; } /* after closing, only the owner can change the numbers */
            const prev = d[k];
            d[k] = { amt, name, at: now, by: role };
            d.log = [...(d.log || []), { at: now, by: role, name, what: `${k === "opening" ? "Opening" : "Closing"} cash ${prev ? `changed from ${prev.amt} to` : "set to"} ${amt}` }].slice(-200);
          } else if (parts[2] === "reopen" && method === "POST") {
            if (role !== "owner" || !d.closing) { err = "forbidden"; return false; }
            d.log = [...(d.log || []), { at: now, by: role, name, what: `Closing removed (was ${d.closing.amt})` }]; d.closing = null;
          } else if (parts[2] === "borrow" && !parts[3] && method === "POST") {
            const amt = money(b.amt), person = str(b.who, 40); if (!amt || !person) { err = !amt ? "amount" : "who"; return false; }
            if (d.closing && role !== "owner") { err = "closed"; return false; }
            const x = { id: randomUUID().slice(0, 8), amt, who: person, note: str(b.note, 120), at: now, name, by: role, returned: false };
            d.borrowed = [...(d.borrowed || []), x];
            d.log = [...(d.log || []), { at: now, by: role, name, what: `${person} borrowed ${amt}${x.note ? ` (${x.note})` : ""}` }].slice(-200);
          } else if (parts[2] === "borrow" && parts[3]) {
            const x = (d.borrowed || []).find((y) => y.id === parts[3]); if (!x) { err = "not_found"; return false; }
            if (method === "PATCH") {
              if (d.closing && role !== "owner") { err = "closed"; return false; }
              x.returned = !!b.returned; x.returnedAt = x.returned ? now : null; x.returnedTo = x.returned ? name : "";
              d.log = [...(d.log || []), { at: now, by: role, name, what: `${x.who}'s ${x.amt} marked ${x.returned ? "returned" : "not returned"}` }].slice(-200);
            } else if (method === "DELETE") {
              if (role !== "owner") { err = "forbidden"; return false; }
              d.borrowed = d.borrowed.filter((y) => y.id !== x.id);
              d.log = [...(d.log || []), { at: now, by: role, name, what: `Removed ${x.who}'s borrowed ${x.amt}` }].slice(-200);
            } else { err = "not_found"; return false; }
          } else { err = "not_found"; return false; }
        }, INIT);
        if (err) return err === "forbidden" ? forbidden() : bad(err, err === "not_found" ? 404 : err === "closed" ? 409 : 400);
        return json(await view(r.data));
      }

      if (parts[1] === "sales" && method === "GET") {
        const today = manilaDay();
        let from = url.searchParams.get("from") || today, to = url.searchParams.get("to") || today;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return bad("dates");
        if (to > today) to = today;
        if (from > to) [from, to] = [to, from];
        const span = daysBetween(from, to) + 1;
        if (span > 93) return bad("range_too_long");
        const days = Array.from({ length: span }, (_, i) => addDays(from, i));
        const pFrom = addDays(from, -span), pTo = addDays(from, -1);
        const pDays = Array.from({ length: span }, (_, i) => addDays(pFrom, i));
        const [cur, prev] = await Promise.all([Promise.all(days.map((d) => daySummary(d, today))), Promise.all(pDays.map((d) => daySummary(d, today)))]);
        const ex = ((await shop().get("expenses", { type: "json" })) || { list: [] }).list;
        const fb = ((await shop().get("feedback", { type: "json" })) || { list: [] }).list.filter((f) => f.day >= from && f.day <= to);
        const cus = ((await shop().get("customers", { type: "json" })) || { map: {} }).map;
        const fromT = new Date(from + "T00:00:00+08:00").getTime(), toT = new Date(to + "T23:59:59+08:00").getTime();
        const newCustomers = Object.values(cus).filter((c) => c.first >= fromT && c.first <= toT).length;
        const sumEx = (list) => list.reduce((a, e) => a + e.amt, 0);
        const exCur = expensesInRange(ex, from, to), exByCat = {};
        exCur.forEach((e) => (exByCat[e.cat] = (exByCat[e.cat] || 0) + e.amt));
        const tot = (arr) => arr.reduce((a, s) => ({ orders: a.orders + s.orders, sales: a.sales + s.sales, cancelled: a.cancelled + s.cancelled }), { orders: 0, sales: 0, cancelled: 0 });
        return json({ from, to, days: days.map((d, i) => ({ day: d, ...cur[i] })), prev: { from: pFrom, to: pTo, ...tot(prev), expenses: sumEx(expensesInRange(ex, pFrom, pTo)) }, expenses: { total: sumEx(exCur), byCat: exByCat }, feedback: { count: fb.length, avg: fb.length ? fb.reduce((a, f) => a + f.stars, 0) / fb.length : 0, recent: fb.slice(0, 20) }, newCustomers });
      }

      // ----- monthly downloads -----
      if (parts[1] === "orders-range" && method === "GET") {
        const today = manilaDay();
        let from = url.searchParams.get("from") || today, to = url.searchParams.get("to") || today;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return bad("dates");
        if (to > today) to = today;
        if (from > to) return json({ from, to, orders: [] });
        const span = daysBetween(from, to) + 1;
        if (span > 31) return bad("range_too_long");
        const all = (await Promise.all(Array.from({ length: span }, (_, i) => listDay(addDays(from, i))))).flat();
        all.sort((a, b) => a.at - b.at);
        return json({ from, to, orders: all });
      }
      if (parts[1] === "stock-month" && method === "GET") {
        const m = url.searchParams.get("m") || "";
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return bad("month");
        const now = manilaDay().slice(0, 7);
        if (m > now) return bad("month");
        const st = shop();
        const later = [];
        for (let k = m; k < now; ) { const d = new Date(k + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); k = d.toISOString().slice(0, 7); later.push(k); if (later.length > 36) break; }
        const [inv, cur, ...rest] = await Promise.all([getInventory(req), st.get(`stockmonth/${m}`, { type: "json" }), ...later.map((k) => st.get(`stockmonth/${k}`, { type: "json" }))]);
        const after = {};
        for (const d of rest) for (const e of (d && d.log) || []) after[e.ing] = Math.round(((after[e.ing] || 0) + e.delta) * 100) / 100;
        const ex = ((await st.get("expenses", { type: "json" })) || { list: [] }).list.filter((e) => e.date.startsWith(m) && /^Restock: /.test(e.desc));
        return json({ month: m, current: m === now, inv: inv.data, log: (cur && cur.log) || [], after, restockCosts: ex });
      }

      // ----- staff attendance: time in / time out with a personal PIN -----
      if (parts[1] === "staff" || parts[1] === "clock" || parts[1] === "attendance") {
        const st = shop();
        const pinHash = (id, pin) => createHash("sha256").update(`ut-staff:${id}:${pin}`).digest("hex");
        const sameHash = (a, b) => { try { return !!a && !!b && timingSafeEqual(Buffer.from(a), Buffer.from(b)); } catch (e) { return false; } };
        const staffDoc = async () => (await st.get("staff", { type: "json" })) || { list: [], mgr: "" };
        const pub = (x) => ({ id: x.id, name: x.name, role: x.role || "", rateType: x.rateType || "day", rate: x.rate || 0, otRate: x.otRate ?? null, active: x.active !== false, hasPin: !!x.pin });
        const otOf = (d) => ({ rate: (d.ot && d.ot.rate) || 0, after: (d.ot && d.ot.after) || 8 });
        const monthOf = (t) => manilaDay(t).slice(0, 7);
        const prevMonth = (m) => { const d = new Date(m + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
        const monthsBetween = (a, b) => { const out = []; let m = a; while (m <= b && out.length < 13) { out.push(m); const d = new Date(m + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); m = d.toISOString().slice(0, 7); } return out; };
        const openShifts = async () => {
          const now = monthOf(Date.now()), docs = await Promise.all([now, prevMonth(now)].map(async (m) => [m, (await st.get(`attend/${m}`, { type: "json" })) || { log: [] }]));
          const open = {}; for (const [m, d] of docs) for (const x of d.log) if (!x.out && !open[x.staff]) open[x.staff] = { ...x, month: m };
          return open;
        };
        const mgrOk = async () => { const d = await staffDoc(); return d.mgr && sameHash(d.mgr, pinHash("manager", req.headers.get("x-mgr-pin") || "")); };
        const slow = () => new Promise((r) => setTimeout(r, 900));

        if (parts[1] === "staff" && !parts[2] && method === "GET") {
          const d = await staffDoc(), today = manilaDay(), worked = {};
          const log = ((await st.get(`attend/${monthOf(Date.now())}`, { type: "json" })) || { log: [] }).log;
          for (const x of log) if (x.out && manilaDay(x.in) === today) worked[x.staff] = (worked[x.staff] || 0) + (x.out - x.in);
          return json({ staff: d.list.filter((x) => x.active !== false).map(pub), mgrSet: !!d.mgr, open: await openShifts(), today: worked, ot: otOf(d), now: Date.now() });
        }
        /* time in or out */
        if (parts[1] === "clock" && method === "POST") {
          const b = await req.json().catch(() => ({}));
          const d = await staffDoc(), who = d.list.find((x) => x.id === b.id && x.active !== false);
          if (!who) return bad("not_found", 404);
          const fails = (await st.get("pinfail", { type: "json" })) || {}, f = fails[who.id];
          if (f && f.n >= 5 && Date.now() - f.at < 120000) return bad("locked", 429);
          if (!who.pin || !sameHash(who.pin, pinHash(who.id, String(b.pin || "")))) {
            fails[who.id] = { n: (f && Date.now() - f.at < 300000 ? f.n : 0) + 1, at: Date.now() }; await st.setJSON("pinfail", fails); await slow();
            return bad("pin", 401);
          }
          if (f) { delete fails[who.id]; await st.setJSON("pinfail", fails); }
          const open = (await openShifts())[who.id], now = Date.now();
          if (open) {
            const r = await casJSON(st, `attend/${open.month}`, (doc) => { const x = doc.log.find((y) => y.sid === open.sid); if (!x || x.out) return false; x.out = now; }, { log: [] });
            return json({ action: "out", name: who.name, in: open.in, out: now, skipped: !!r.skipped });
          }
          const shift = { sid: randomUUID().slice(0, 8), staff: who.id, in: now, out: null };
          await casJSON(st, `attend/${monthOf(now)}`, (doc) => { doc.log.push(shift); }, { log: [] });
          return json({ action: "in", name: who.name, in: now });
        }
        /* manager PIN: set the first time, change later with the old one */
        if (parts[1] === "staff" && parts[2] === "mgr" && method === "POST") {
          const b = await req.json().catch(() => ({})), pin = String(b.pin || "");
          if (!/^\d{4,8}$/.test(pin)) return bad("pin_format");
          const d = await staffDoc();
          if (d.mgr && !sameHash(d.mgr, pinHash("manager", String(b.oldPin || "")))) { await slow(); return bad("pin", 401); }
          await casJSON(st, "staff", (doc) => { doc.mgr = pinHash("manager", pin); }, { list: [], mgr: "" });
          return json({ ok: true });
        }
        /* forgot the manager PIN: the owner passcode can clear it (kitchen/cashier passcodes can't reach this) */
        if (parts[1] === "staff" && parts[2] === "mgr-reset" && method === "POST") {
          await casJSON(st, "staff", (doc) => { doc.mgr = ""; }, { list: [], mgr: "" });
          return json({ ok: true });
        }
        if (parts[1] === "staff" && parts[2] === "check" && method === "POST") { if (await mgrOk()) return json({ ok: true }); await slow(); return bad("pin", 401); }
        /* everything below is for the manager only */
        if (!(await mgrOk())) { await slow(); return bad("mgr", 401); }

        if (parts[1] === "staff" && !parts[2] && method === "PUT") {
          const b = await req.json().catch(() => ({}));
          const name = str(b.name, 40); if (!name) return bad("name");
          const pin = b.pin === undefined || b.pin === "" ? null : String(b.pin);
          if (pin !== null && !/^\d{4,6}$/.test(pin)) return bad("pin_format");
          const rate = Math.max(0, Math.min(100000, Math.round(Number(b.rate) * 100) / 100 || 0)), rateType = b.rateType === "hour" ? "hour" : "day";
          const otRate = b.otRate === null || b.otRate === undefined || b.otRate === "" ? null : Math.max(0, Math.min(100000, Math.round(Number(b.otRate) * 100) / 100 || 0));
          let saved = null;
          const r = await casJSON(st, "staff", (doc) => {
            let x = b.id && doc.list.find((y) => y.id === b.id);
            if (!x) { if (pin === null) return false; x = { id: randomUUID().slice(0, 8), active: true }; doc.list.push(x); }
            Object.assign(x, { name, role: str(b.role, 30), rate, rateType, otRate, active: b.active !== false });
            if (pin !== null) x.pin = pinHash(x.id, pin);
            saved = x;
          }, { list: [], mgr: "" });
          if (r.skipped) return bad("pin_required");
          return json({ staff: r.data.list.filter((x) => x.active !== false).map(pub), saved: pub(saved) });
        }
        /* overtime: default pay per overtime hour, and after how many hours in a day overtime starts */
        if (parts[1] === "staff" && parts[2] === "ot" && method === "PUT") {
          const b = await req.json().catch(() => ({}));
          const rate = Math.max(0, Math.min(100000, Math.round(Number(b.rate) * 100) / 100 || 0)), after = Math.max(1, Math.min(16, Math.round(Number(b.after) * 4) / 4 || 8));
          const r = await casJSON(st, "staff", (doc) => { doc.ot = { rate, after }; }, { list: [], mgr: "" });
          return json({ ot: otOf(r.data) });
        }
        if (parts[1] === "staff" && parts[2] && method === "DELETE") {
          const r = await casJSON(st, "staff", (doc) => { const x = doc.list.find((y) => y.id === parts[2]); if (!x) return false; x.active = false; }, { list: [], mgr: "" });
          return json({ staff: r.data.list.filter((x) => x.active !== false).map(pub) });
        }
        if (parts[1] === "attendance" && method === "GET") {
          const today = manilaDay();
          let from = url.searchParams.get("from") || today.slice(0, 8) + "01", to = url.searchParams.get("to") || today;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return bad("dates");
          if (daysBetween(from, to) > 92) return bad("range_too_long");
          const months = monthsBetween(prevMonth(from.slice(0, 7)), to.slice(0, 7));
          const docs = await Promise.all(months.map(async (m) => [m, (await st.get(`attend/${m}`, { type: "json" })) || { log: [] }]));
          const shifts = [];
          for (const [m, d] of docs) for (const x of d.log) { const day = manilaDay(x.in); if (day >= from && day <= to) shifts.push({ ...x, month: m, day }); }
          shifts.sort((a, b) => a.in - b.in);
          const d = await staffDoc();
          return json({ from, to, shifts, staff: d.list.map(pub), ot: otOf(d), now: Date.now() });
        }
        /* fix a shift (forgot to time out, wrong time) or add one by hand */
        if (parts[1] === "attendance" && method === "PUT") {
          const b = await req.json().catch(() => ({}));
          const tin = Number(b.in), tout = b.out === null || b.out === "" || b.out === undefined ? null : Number(b.out);
          if (!Number.isFinite(tin) || (tout !== null && (!Number.isFinite(tout) || tout <= tin || tout - tin > 24 * 3600e3))) return bad("times");
          const d = await staffDoc(); if (!d.list.some((x) => x.id === b.staff)) return bad("staff");
          const m = monthOf(tin);
          if (b.sid && b.month && b.month !== m) await casJSON(st, `attend/${b.month}`, (doc) => { doc.log = doc.log.filter((x) => x.sid !== b.sid); }, { log: [] });
          await casJSON(st, `attend/${m}`, (doc) => {
            const x = b.sid && doc.log.find((y) => y.sid === b.sid);
            if (x) Object.assign(x, { staff: b.staff, in: tin, out: tout, edited: Date.now() });
            else doc.log.push({ sid: b.sid || randomUUID().slice(0, 8), staff: b.staff, in: tin, out: tout, edited: Date.now() });
          }, { log: [] });
          return json({ ok: true });
        }
        if (parts[1] === "attendance" && parts[2] && parts[3] && method === "DELETE") {
          if (!/^\d{4}-\d{2}$/.test(parts[2])) return bad("month");
          await casJSON(st, `attend/${parts[2]}`, (doc) => { doc.log = doc.log.filter((x) => x.sid !== parts[3]); }, { log: [] });
          return json({ ok: true });
        }
        return bad("not_found", 404);
      }

      if (parts[1] === "customers" && method === "GET") {
        const d = (await shop().get("customers", { type: "json" })) || { map: {} };
        return json({ customers: Object.values(d.map), rewards: (await getSettings()).rewards });
      }

      if (parts[1] === "feedback" && method === "GET") {
        const d = (await shop().get("feedback", { type: "json" })) || { list: [] };
        return json({ list: d.list.slice(0, 200) });
      }

      if (parts[1] === "expenses") {
        const st = shop();
        const all = async () => ({ list: ((await st.get("expenses", { type: "json" })) || { list: [] }).list, ...(await expCfg()) });
        if (!parts[2] && method === "GET") return json(await all());
        /* owner edits the category list and the supplier buttons */
        if (parts[2] === "config" && method === "PUT") {
          const b = (await req.json().catch(() => null)) || {};
          const cats = cleanList(b.cats, 20, 30), sups = cleanList(b.sups, 60, 40);
          if (!cats.length) return bad("cats");
          await casJSON(st, "expense-config", (d) => { d.cats = cats; d.sups = sups; }, {});
          return json(await all());
        }
        if (parts[2] && parts[3] === "photo") {
          if (method === "GET") return await receiptResp(parts[2]);
          const list = ((await st.get("expenses", { type: "json" })) || { list: [] }).list;
          if (!list.some((x) => x.id === parts[2])) return bad("not_found", 404);
          if (method === "POST") {
            const b = (await req.json().catch(() => null)) || {};
            const rc = receiptBuf(b.photo); if (rc.err) return bad(rc.err, rc.err === "too_big" ? 413 : 400);
            await saveReceipt(parts[2], rc);
          } else if (method === "DELETE") await st.delete(`exp-photo/${parts[2]}`);
          else return bad("not_found", 404);
          await casJSON(st, "expenses", (d) => { const e = d.list.find((x) => x.id === parts[2]); if (!e) return false; e.photo = method === "POST"; }, { list: [] });
          return json(await all());
        }
        if (!parts[2] && method === "POST") {
          const b = await req.json().catch(() => ({}));
          const amt = Math.round(Number(b.amt) * 100) / 100;
          if (!(amt > 0 && amt < 1e8)) return bad("amount");
          const rc = b.photo ? receiptBuf(b.photo) : null; if (rc && rc.err) return bad(rc.err, rc.err === "too_big" ? 413 : 400);
          const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : manilaDay(), cfg = await expCfg();
          const e = { id: str(b.id, 12) || randomUUID().slice(0, 8), date, cat: pickCat(cfg, b.cat), sup: await pickSup(cfg, b.sup), desc: str(b.desc, 80) || "Expense", amt, status: b.status === "unpaid" ? "unpaid" : "paid", due: /^\d{4}-\d{2}-\d{2}$/.test(b.due || "") ? b.due : "", repeat: !!b.repeat, paidAt: b.status === "unpaid" ? 0 : Date.now() };
          if (rc) { await saveReceipt(e.id, rc); e.photo = true; }
          await casJSON(st, "expenses", (d) => { const i = d.list.findIndex((x) => x.id === e.id); if (i >= 0) d.list[i] = { ...d.list[i], ...e }; else d.list.unshift(e); if (d.list.length > 5000) d.list.length = 5000; }, { list: [] });
          return json(await all());
        }
        if (parts[2] && parts[3] === "pay" && method === "POST") {
          const r = await casJSON(st, "expenses", (d) => {
            const e = d.list.find((x) => x.id === parts[2]); if (!e || e.status === "paid") return false;
            e.status = "paid"; e.paidAt = Date.now();
            if (e.repeat) { const nd = (x) => { const t = new Date(x + "T00:00:00Z"); t.setUTCMonth(t.getUTCMonth() + 1); return t.toISOString().slice(0, 10); }; d.list.unshift({ ...e, id: randomUUID().slice(0, 8), date: nd(e.date), due: e.due ? nd(e.due) : "", status: "unpaid", paidAt: 0 }); e.repeat = false; }
          }, { list: [] });
          return json({ list: r.data.list });
        }
        if (parts[2] && method === "DELETE") {
          let gone = null;
          const r = await casJSON(st, "expenses", (d) => { gone = d.list.find((x) => x.id === parts[2]); d.list = d.list.filter((x) => x !== gone); }, { list: [] });
          if (gone && gone.photo) await st.delete(`exp-photo/${parts[2]}`);
          return json({ list: r.data.list });
        }
      }
      if (parts[1] === "menu" && method === "PUT") {
        let clean;
        try { clean = cleanMenu(await req.json()); } catch (e) { return bad(e.code || "bad_menu"); }
        await shop().setJSON("menu", clean);
        MENU = clean; MENU_AT = Date.now();
        await syncMenuStock(req, clean);
        return json(clean);
      }

      // ----- stock -----
      if (parts[1] === "stock" && !parts[2] && method === "GET") {
        const cur = await getInventory(req);
        const [lg, bt] = await Promise.all([shop().get("stocklog", { type: "json" }), shop().get("batches", { type: "json" })]);
        return json({ inv: invFor(cur.data, role), log: ((lg && lg.log) || []).slice(0, 80), batches: ((bt && bt.list) || []).slice(0, 200).map((x) => batchFor(x, role)) });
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
          found = true; inv.sample = false; delete it.tracked;
          const before = it.qty;
          it.qty = Math.round((modeA === "add" ? before + amount : modeA === "remove" ? before - amount : amount) * 100) / 100;
          if (modeA === "set" || it.qty > (it.full || 0)) it.full = Math.max(it.full || 0, it.qty);
          const c = Number(b.cost); if (modeA === "add" && amount > 0 && Number.isFinite(c) && c > 0) it.cost = Math.round((c / amount) * 1e6) / 1e6; /* price per g / ml / oz / pc from this restock */
          delta = Math.round((it.qty - before) * 100) / 100;
        });
        if (!found) return bad("not_found", 404);
        const reason = { add: "Restock", set: "Count", remove: "Waste / used" }[modeA] + (str(b.note, 60) ? ` · ${str(b.note, 60)}` : "");
        await addLog([{ at: Date.now(), ing: b.id, delta, reason }]);
        const cost = Number(b.cost);
        if (modeA === "add" && Number.isFinite(cost) && cost > 0) {
          const it = inv.items.find((x) => x.id === b.id);
          await casJSON(shop(), "expenses", (d) => { d.list.unshift({ id: randomUUID().slice(0, 8), date: manilaDay(), cat: it && it.group === "Packaging" ? "Packaging" : "Ingredients", desc: `Restock: ${it ? it.name : b.id}`, amt: Math.round(cost * 100) / 100, status: "paid", paidAt: Date.now() }); }, { list: [] });
        }
        return json({ inv: invFor(inv, role) });
      }
      if (parts[1] === "stock" && parts[2] === "item" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        const name = str(b.name, 50); if (!name) return bad("name");
        const unit = UNITS.includes(b.unit) ? b.unit : "pcs";
        const group = str(b.group, 30) || "Other";
        const low = Math.max(0, Number(b.low) || 0), full = Math.max(0, Number(b.full) || 0);
        const inv = await updateInventory(req, (inv) => {
          let it = b.id && inv.items.find((x) => x.id === b.id);
          const cost = b.cost === null || b.cost === "" ? null : Number(b.cost);
          if (!it) { let id = slug(name) || "item"; while (inv.items.some((x) => x.id === id)) id += "-2"; const qty = Math.max(0, Number(b.qty) || 0); it = { id, name, group, unit, qty, low, full: full || qty }; inv.items.push(it); }
          else Object.assign(it, { name, group, low, full: full || it.full });
          if (cost === null) delete it.cost; else if (Number.isFinite(cost) && cost >= 0) it.cost = Math.round(cost * 1e6) / 1e6;
        });
        return json({ inv });
      }
      if (parts[1] === "stock" && parts[2] === "item" && parts[3] && method === "DELETE") {
        const inv = await updateInventory(req, (inv) => {
          const gone = parts[3];
          inv.items = inv.items.filter((x) => x.id !== gone);
          /* also drop every use of it, so no flavor, dip or recipe points at an item that no longer exists */
          const keep = (arr) => (arr || []).filter((x) => x.ing !== gone);
          inv.perPiece = keep(inv.perPiece); inv.takeoutOrder = keep(inv.takeoutOrder);
          for (const r of Object.values(inv.recipes || {})) { r.all = keep(r.all); r.takeout = keep(r.takeout); }
          for (const [key, off] of [["flavors", "noFlavor"], ["dips", "noDip"]]) for (const [n, v] of Object.entries(inv[key] || {})) if (v.ing === gone) { delete inv[key][n]; inv[off] = [...new Set([...(inv[off] || []), n])].slice(-100); }
          if (inv.dipCup === gone) inv.dipCup = "";
          if (inv.batchRecipes) { delete inv.batchRecipes[gone]; for (const r of Object.values(inv.batchRecipes)) r.ings = keep(r.ings); }
        });
        return json({ inv });
      }
      /* sauces made in-house: a recipe says what one batch uses and how much it makes */
      if (parts[1] === "stock" && parts[2] === "recipe" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        let err = "";
        const inv = await updateInventory(req, (inv) => {
          const ids = new Set(inv.items.map((x) => x.id));
          if (!ids.has(b.item)) { err = "item"; return false; }
          const ings = (Array.isArray(b.ings) ? b.ings : []).filter((x) => x && ids.has(x.ing) && x.ing !== b.item && Number(x.amt) > 0).map((x) => ({ ing: x.ing, amt: Math.round(Number(x.amt) * 1000) / 1000 })).slice(0, 40);
          const yld = Number(b.yield);
          if (!(yld > 0) || yld > 1e8) { err = "yield"; return false; }
          if (!ings.length) { err = "ings"; return false; }
          inv.batchRecipes = inv.batchRecipes || {};
          inv.batchRecipes[b.item] = { yield: Math.round(yld * 1000) / 1000, ings, note: str(b.note, 200), updated: Date.now() };
        });
        if (err) return bad(err);
        return json({ inv: invFor(inv, role) });
      }
      if (parts[1] === "stock" && parts[2] === "recipe" && parts[3] && method === "DELETE") {
        const inv = await updateInventory(req, (inv) => { if (!inv.batchRecipes || !inv.batchRecipes[parts[3]]) return false; delete inv.batchRecipes[parts[3]]; });
        return json({ inv: invFor(inv, role) });
      }
      if (parts[1] === "stock" && parts[2] === "batch" && method === "POST") {
        const b = await req.json().catch(() => ({}));
        const n = Number(b.batches);
        if (!(n > 0) || n > 1000) return bad("batches");
        const day = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") && b.date <= manilaDay() ? b.date : manilaDay();
        let rec = null, err = "";
        const inv = await updateInventory(req, (inv) => {
          const r = (inv.batchRecipes || {})[b.item], out = inv.items.find((x) => x.id === b.item);
          if (!r || !out) { err = "not_found"; return false; }
          const I = Object.fromEntries(inv.items.map((x) => [x.id, x]));
          const at = Date.now(), ings = [];
          let cost = 0, missing = 0;
          for (const x of r.ings) {
            const it = I[x.ing]; if (!it) continue;
            const amt = Math.round(x.amt * n * 1000) / 1000;
            const c = typeof it.cost === "number" ? Math.round(amt * it.cost * 100) / 100 : null;
            if (c === null) missing++; else cost += c;
            it.qty = Math.round((it.qty - amt) * 100) / 100; delete it.tracked;
            ings.push({ ing: it.id, name: it.name, unit: it.unit, amt, cost: c, short: it.qty < 0 });
          }
          const made = Math.round(r.yield * n * 1000) / 1000;
          out.qty = Math.round((out.qty + made) * 100) / 100; delete out.tracked; inv.sample = false;
          if (out.qty > (out.full || 0)) out.full = out.qty;
          cost = Math.round(cost * 100) / 100;
          if (!missing && made > 0 && cost > 0) out.cost = Math.round((cost / made) * 1e6) / 1e6; /* the sauce's own price per unit, from what went into it */
          rec = { id: randomUUID().slice(0, 8), at, day, item: out.id, name: out.name, unit: out.unit, batches: n, made, ings, cost, missing, by: str(b.by, 40), note: str(b.note, 120) };
        });
        if (err) return bad(err, 404);
        await addLog([...rec.ings.map((x) => ({ at: rec.at, ing: x.ing, delta: -x.amt, reason: `Batch · ${rec.name}` })), { at: rec.at, ing: rec.item, delta: rec.made, reason: `Made batch${rec.batches !== 1 ? ` ×${rec.batches}` : ""}${rec.note ? " · " + rec.note : ""}` }]);
        await casJSON(shop(), "batches", (d) => { d.list.unshift(rec); d.list = d.list.slice(0, 2000); }, { list: [] });
        return json({ inv: invFor(inv, role), batch: batchFor(rec, role) });
      }
      if (parts[1] === "stock" && parts[2] === "usage" && method === "PUT") {
        const b = await req.json().catch(() => ({}));
        const inv = await updateInventory(req, (inv) => {
          const ids = new Set(inv.items.map((x) => x.id));
          const clean = (arr) => (Array.isArray(arr) ? arr.filter((x) => x && ids.has(x.ing) && Number(x.amt) > 0).map((x) => ({ ing: x.ing, amt: Math.round(Number(x.amt) * 1000) / 1000 })).slice(0, 20) : []);
          if (b.recipes && typeof b.recipes === "object") for (const [k, v] of Object.entries(b.recipes)) inv.recipes[k] = { all: clean(v.all), takeout: clean(v.takeout) };
          if (b.perPiece) inv.perPiece = clean(b.perPiece);
          if (b.takeoutOrder) inv.takeoutOrder = clean(b.takeoutOrder);
          /* sauce per flavor and amount per dip: the list sent is the whole list, so a row left out is removed.
             Removed names are remembered so saving the menu doesn't add them back. */
          const replaceMap = (sent, key, offKey) => {
            if (!sent || typeof sent !== "object") return;
            const next = {};
            for (const [n, v] of Object.entries(sent)) { const name = str(n, 40); if (name && v && ids.has(v.ing)) next[name] = { ing: v.ing, amt: Math.max(0, Math.round(Number(v.amt) * 1000) / 1000 || 0) }; }
            const gone = Object.keys(inv[key] || {}).filter((n) => !(n in next));
            inv[offKey] = [...new Set([...(inv[offKey] || []).filter((n) => !(n in next)), ...gone])].slice(-100);
            inv[key] = next;
          };
          replaceMap(b.flavors, "flavors", "noFlavor");
          replaceMap(b.dips, "dips", "noDip");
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
        if (typeof b.promo === "string") s.promo = str(b.promo, 140);
        if (typeof b.vat === "boolean") s.vat = b.vat;
        if (typeof b.tables === "boolean") s.tables = b.tables;
        if (b.biz && typeof b.biz === "object") s.biz = { trade: str(b.biz.trade, 60), owner: str(b.biz.owner, 80), address: str(b.biz.address, 200), tin: str(b.biz.tin, 25), branch: str(b.biz.branch, 10), phone: str(b.biz.phone, 40) };
        if (b.wait !== undefined) s.wait = Math.max(0, Math.min(180, parseInt(b.wait) || 0));
        if (b.rewards && typeof b.rewards === "object") {
          const r = b.rewards, n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d; };
          s.rewards = { on: r.on !== false, needed: n(r.needed, 2, 50, 10), minSpend: n(r.minSpend, 0, 10000, 150), value: n(r.value, 0, 5000, 175) };
        }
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
}
