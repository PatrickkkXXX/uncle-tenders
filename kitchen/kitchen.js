/* Shared script for the owner (/owner/), cashier (/cashier/) and kitchen (/kitchen/) pages.
   Every request carries the passcode; the server decides what that passcode may do. */
(async () => {
const { esc, peso, pic, api, dayKey, clock } = UT;
const ROLE = document.body.dataset.role || "owner";
/* parts of the page that aren't on this screen get a throwaway element, so the shared code never breaks */
const $ = (s) => document.querySelector(s) || document.createElement("div");
const CAN = { pay: ROLE !== "kitchen", money: ROLE !== "kitchen", cancel: ROLE !== "kitchen" };
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove("on"), 2400); }
const SK = "ut-pass-" + ROLE, ss = { get() { try { return localStorage.getItem(SK) || sessionStorage.getItem(SK) || ""; } catch (e) { return ""; } }, set(v) { try { if (v) { sessionStorage.setItem(SK, v); if (ROLE !== "owner") localStorage.setItem(SK, v); } else { sessionStorage.removeItem(SK); localStorage.removeItem(SK); } } catch (e) {} } };
const ALLOW = { owner: ["owner"], cashier: ["cashier", "owner"], kitchen: ["kitchen", "cashier", "owner"] }[ROLE] || ["owner"];
const STATUS = [["new", "New"], ["prep", "Preparing"], ["ready", "Ready"], ["done", "Completed"]];

await UT.load();
const M = UT.menu.items, byId = UT.byId;
let PASS = ss.get(), ORD = [], SET = { accepting: true, soldOut: {}, photos: {} }, seen = null, audio = null, timer = null, DAY = dayKey(Date.now());

async function login(p) {
  try { const r = await api("admin/check", { pass: p }); return ALLOW.includes(r.role) ? "ok" : "wrongpage"; }
  catch (e) { return e.code === "setup" ? "setup" : e.status === 401 ? "bad" : "down"; }
}
$("#gateForm").onsubmit = async (e) => {
  e.preventDefault(); const p = $("#pass").value; if (!p) return;
  const b = $("#unlock"); b.disabled = true; b.textContent = "Checking…";
  const label = b.dataset.label || b.textContent; b.dataset.label = label;
  const r = await login(p); b.disabled = false; b.textContent = label;
  const msg = { bad: "That passcode didn't match", wrongpage: "That passcode is for a different page.", setup: "The passcode isn't set up yet. Add the OWNER_PASS secret in Cloudflare (see README).", down: "Can't reach the server. Check the connection." }[r];
  $("#passErr").textContent = msg || ""; $("#f-pass").classList.toggle("bad", r !== "ok");
  if (r === "ok") { PASS = p; ss.set(p); start(); }
};
$("#lock").onclick = () => { ss.set(""); PASS = ""; clearTimeout(timer); location.reload(); };

async function start() {
  $("#gate").hidden = true; $("#lock").hidden = false; $("#tabs").hidden = false; showTab(location.hash.replace("#", "") || "orders");
  window.KITCHEN = { role: ROLE, pass: PASS, toast, takePayment: (o, r) => takePayment(o, r), refresh: () => loadOrders(), addOrder: (o) => { if (!ORD.some((x) => x.id === o.id)) { ORD = [o, ...ORD]; if (seen) seen.add(o.id); render(seen); } }, showTab, sets: () => SET, call: (path, o = {}) => api(path, { ...o, pass: PASS }) }; document.dispatchEvent(new Event("kitchen-ready"));
  $("#day").value = DAY; $("#day").max = dayKey(Date.now());
  if (ROLE === "owner") { $("#roleLinks").hidden = false; loadPasses(); }
  await loadState(); loop(); startLive();
  setInterval(loadState, 60000);
  setInterval(() => { if (lastOk) $("#sync").textContent = LIVE ? liveLabel() : `Live · checked ${Math.max(0, Math.round((Date.now() - lastOk) / 1000))}s ago`; }, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loadOrders(); });
  addEventListener("focus", () => loadOrders());
  addEventListener("online", () => loadOrders());
}
/* owner: kitchen and cashier passcodes */
async function loadPasses() {
  try { const r = await api("admin/passes", { pass: PASS }); showPass(r); } catch (e) {}
}
function showPass(r) { $("#pcKitchenSt").textContent = r.kitchen ? "· set" : "· not set yet"; $("#pcCashierSt").textContent = r.cashier ? "· set" : "· not set yet"; }
$("#savePasses").onclick = async () => {
  const k = $("#pcKitchen").value.trim(), c = $("#pcCashier").value.trim(), body = {};
  if (k) body.kitchen = k; if (c) body.cashier = c;
  if (!k && !c) return toast("Type a new passcode first");
  if ((k && k.length < 4) || (c && c.length < 4)) return toast("Use at least 4 characters");
  if ([k, c].includes(PASS)) return toast("Use a different passcode from your owner passcode");
  try { const r = await api("admin/passes", { method: "PUT", pass: PASS, body }); showPass(r); $("#pcKitchen").value = ""; $("#pcCashier").value = ""; toast("Passcodes saved"); } catch (e) { toast("Could not save"); }
};
/* ---------- live updates ----------
   The screen keeps a live line (WebSocket) open to the server. When an order or table request is added or changed,
   the server sends a tiny signal and only then is the order list downloaded again. No checking every few seconds.
   If the line drops (Wi-Fi blip, server update), the screen falls back to a quick "has anything changed?" check
   every few seconds until the line is back, so no order is ever missed. While live, that check runs only every 5 min as a safety net. */
let PAUSED = false, lastOk = 0, inflight = false, VER = -1, LIVE = false, WS = null, RT = null, rtWait = 2000, bounce = 0, hb = 0, pongAt = 0;
const inHours = () => { const s = UT.menu && UT.menu.shop; if (!s) return true; const n = UT.mnl(); return n >= s.openMinutes - 45 && n < s.closeMinutes + 90; };
const nextDelay = () => LIVE ? 300000 : document.hidden ? 20000 : inHours() ? 3000 : 30000;
async function check() {
  if (PAUSED) return;
  try {
    const r = await api(`admin/orders-ver?day=${encodeURIComponent(DAY)}`, { pass: PASS });
    if (r.v !== VER || !lastOk) { await loadOrders(); VER = r.v; } else { lastOk = Date.now(); $("#sync").textContent = liveLabel(); }
  } catch (e) { if (e.status === 402) PAUSED = true; else if (e.status === 401 || e.status === 403) { ss.set(""); location.reload(); } else await loadOrders(); }
}
const liveLabel = () => LIVE ? "Live · instant updates" : "Live · checked just now";
function loop() { clearTimeout(timer); check().finally(() => { timer = setTimeout(loop, nextDelay()); }); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) loop(); });
async function startLive() {
  if (typeof WebSocket === "undefined") return; /* very old browser: the regular check does the job */
  try { RT = await api("admin/rt", { pass: PASS }); } catch (e) { RT = null; }
  if (!RT || RT.mode !== "ws") { setTimeout(startLive, rtWait); rtWait = Math.min(rtWait * 2, 60000); return; }
  try { if (WS) WS.close(); } catch (e) {}
  const me = (WS = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${RT.url}`));
  const drop = () => { /* fall back to checking right away, then reconnect */
    if (WS !== me) return; WS = null; LIVE = false; clearInterval(hb);
    try { me.close(); } catch (e) {}
    loop(); setTimeout(startLive, rtWait); rtWait = Math.min(rtWait * 2, 60000);
  };
  me.onopen = () => {
    LIVE = true; rtWait = 2000; pongAt = Date.now(); $("#sync").textContent = liveLabel();
    loop(); /* catch up on anything that changed while the line was down */
    clearInterval(hb); hb = setInterval(() => { if (Date.now() - pongAt > 60000) return drop(); try { me.send("ping"); } catch (e) { drop(); } }, 25000); /* is the line still alive? */
  };
  me.onmessage = (ev) => {
    if (ev.data === "pong") { pongAt = Date.now(); return; }
    let m = null; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m && m.type === "changed" && m.day === DAY) { clearTimeout(bounce); bounce = setTimeout(() => check(), 200); } /* several changes at once = one refresh */
  };
  me.onclose = drop; me.onerror = drop;
}
addEventListener("online", () => { if (!WS && PASS) startLive(); });

/* tabs */
const TABS = [...document.querySelectorAll("#tabs [data-tab]")].map((b) => b.dataset.tab);
/* how long each order has been waiting; orange near the target time, red when late */
function waitTag(o) {
  const target = (SET && SET.wait) || 15;
  if (["new", "prep", "ready"].includes(o.status)) {
    const m = Math.floor((Date.now() - (o.confirmedAt || o.at)) / 60000), cls /* pick-up orders: from when the payment was confirmed */ = m >= target ? "late" : m >= target * 0.66 ? "warn" : "ok";
    return `<span class="timer ${cls}" title="Waiting time (target ${target} min)">${m < 1 ? "<1" : m} min</span> `;
  }
  if (o.status === "done" && o.updated) return `<span class="timer done">Served in ${Math.max(1, Math.round((o.updated - o.at) / 60000))} min</span> `;
  return "";
}
function showTab(t) {
  if (!TABS.includes(t)) t = TABS[0] || "orders";
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  document.querySelectorAll("[data-view]").forEach((v) => (v.hidden = v.dataset.view !== t));
  if (location.hash !== "#" + t) history.replaceState(null, "", "#" + t);
  document.dispatchEvent(new Event("tab-" + t));
}
document.querySelectorAll("#tabs [data-tab]").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

/* table requests (water, bill …) */
const REQ_L = { water: "Water", utensils: "Utensils", tissue: "Tissue", bill: "The bill", staff: "Call staff" };
let reqSeen = null;
function renderReqs(list) {
  list = (list || []).filter((r) => !r.done).sort((a, b) => a.at - b.at);
  const ids = new Set(list.map((r) => r.id));
  if (reqSeen && list.some((r) => !reqSeen.has(r.id))) { const r = list.find((x) => !reqSeen.has(x.id)); toast(`Table ${r.table}: ${REQ_L[r.type] || r.type}`); beep(); }
  reqSeen = ids;
  const b = $("#reqBadge"); b.hidden = !list.length; b.textContent = list.length;
  $("#reqbar").innerHTML = list.map((r) => `<div class="req"><span>Table ${esc(r.table)} · ${esc(REQ_L[r.type] || r.type)}${r.note ? " · " + esc(r.note) : ""} <span style="opacity:.7;font-weight:600">· ${ago(r.at)}</span></span><button class="btn gold" data-reqdone="${esc(r.id)}">Done</button></div>`).join("");
}
$("#reqbar").addEventListener("click", async (e) => { const b = e.target.closest("[data-reqdone]"); if (!b) return; b.disabled = true; try { await api(`admin/requests/${encodeURIComponent(b.dataset.reqdone)}?day=${DAY}`, { method: "PATCH", pass: PASS, body: { done: true } }); b.closest(".req").remove(); loadOrders(); } catch (err) { b.disabled = false; toast("Could not save"); } });

async function loadState() {
  try { SET = await api("state"); } catch (e) { console.error("state", e); if (!SET.loaded) { renderSide(); const m = $("#mlist"); if (m && !m.children.length) m.innerHTML = '<p class="backend">Could not load the shop settings. Check the internet. <button class="linkb" id="mlRetry">Try again</button></p>'; } return; }
  SET.loaded = true; renderSide();
}
async function loadOrders() {
  if (inflight) return; inflight = true;
  try {
    const r = await api(`admin/orders?day=${encodeURIComponent(DAY)}`, { pass: PASS });
    const list = r.orders || [];
    const isToday = DAY === dayKey(Date.now());
    if (seen && isToday) {
      /* new orders, plus pick-up orders whose payment was just confirmed: they reach the kitchen now */
      const fresh = list.filter((o) => !held(o) && (!seen.has(o.id) || heldSeen.has(o.id)) && o.status !== "cancelled");
      if (fresh.length) { toast(`New order #${fresh[0].no}${fresh[0].table ? " · table " + fresh[0].table : ""}`); beep(); if (window.PRINT && window.PRINT.autoSlipOk()) for (const o of fresh.slice().reverse()) await window.PRINT.slip(o); }
      else {
        const nh = list.find((o) => held(o) && !seen.has(o.id)), nr = list.find((o) => held(o) && o.payRef && !refSeen.has(o.id));
        if (nr) { toast(`#${nr.no} sent a ${nr.payL} reference. Check it and confirm`); beep(); }
        else if (nh) { toast(`Pick-up #${nh.no} waiting for ${nh.payL} payment`); beep(); }
      }
    }
    heldSeen = new Set(list.filter(held).map((o) => o.id)); refSeen = new Set(list.filter((o) => held(o) && o.payRef).map((o) => o.id));
    const prev = seen; seen = new Set(list.map((o) => o.id)); ORD = list;
    if (DAY === dayKey(Date.now())) renderReqs(r.requests); else renderReqs([]);
    lastOk = Date.now(); $("#sync").textContent = liveLabel(); $("#banner").innerHTML = "";
    render(prev);
  } catch (e) {
    if (e.status === 401 || e.status === 403) { ss.set(""); location.reload(); return; }
    console.error(e);
    $("#banner").innerHTML = `<div class="err-banner">${e.status ? "Can't reach the server. Orders may be out of date. Retrying…" : "Something went wrong showing the orders: " + esc(e.message || e) + ". Please send this to whoever set up the site."}</div>`;
  } finally { inflight = false; }
}
function beep() { if (!audio || !$("#sound").checked) return; try { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.7); o.start(); o.stop(audio.currentTime + 0.7); } catch (e) {} }
$("#sound").onchange = (e) => { if (e.target.checked && !audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); beep(); } catch (err) {} } };
$("#day").onchange = (e) => { DAY = e.target.value || dayKey(Date.now()); seen = null; $("#dayTitle").textContent = DAY === dayKey(Date.now()) ? "Today's orders" : `Orders for ${DAY}`; loadOrders(); };
$("#saveOrdering").onclick = async () => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { wait: $("#waitIn").value, promo: $("#promoIn").value } }); renderSide(); toast("Saved. Customers see it on their next refresh"); } catch (e) { toast("Could not save"); } };
($("#tablesOn") || {}).onchange = async (e) => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { tables: e.target.checked } }); renderSide(); toast(e.target.checked ? "Table numbers on" : "Table numbers off"); } catch (err) { e.target.checked = !e.target.checked; toast("Could not save"); } };
($("#vatReg") || {}).onchange = async (e) => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { vat: e.target.checked } }); toast("Saved"); } catch (err) { e.target.checked = !e.target.checked; toast("Could not save"); } };
($("#saveBiz") || {}).onclick = async () => { const v = (id) => $(id).value.trim(); try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { biz: { trade: v("#bzTrade"), owner: v("#bzOwner"), address: v("#bzAddr"), tin: v("#bzTin"), branch: v("#bzBranch"), phone: v("#bzPhone") } } }); toast("Business details saved"); } catch (e) { toast("Could not save"); } };
$("#saveRewards").onclick = async () => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { rewards: { on: $("#rwOn").checked, needed: $("#rwNeed").value, minSpend: $("#rwMin").value, value: $("#rwVal").value } } }); renderSide(); toast("Stamp card saved"); } catch (e) { toast("Could not save"); } };
$("#accepting").onchange = async (e) => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { accepting: e.target.checked } }); toast(e.target.checked ? "Taking online orders" : "Online orders paused"); } catch (err) { toast("Could not save"); e.target.checked = !e.target.checked; } };

const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : Math.floor(m / 60) + " h " + (m % 60) + " min ago"; };
/* website pick-up orders waiting for their GCash/Maya payment to be confirmed (never sent to the kitchen screen) */
const HOLD_MIN = 30;
const held = (o) => !!o.hold && o.status !== "cancelled";
let heldSeen = new Set(), refSeen = new Set();
function heldBox() {
  let el = document.getElementById("heldBox");
  if (!el) { el = document.createElement("div"); el.id = "heldBox"; const k = document.getElementById("kfil"); if (k && k.parentNode) k.parentNode.insertBefore(el, k); }
  return el;
}
function renderHeld(list) {
  const el = heldBox();
  if (!CAN.pay || !list.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<div class="held"><h3>Waiting for payment <b>${list.length}</b></h3>
    <p class="backend">Pick-up orders paid online. Find the payment in the shop's GCash / Maya app (same amount and reference number), then tap Confirm. They go to the kitchen only after you confirm.</p>
    ${list.sort((a, b) => a.at - b.at).map((o) => { const left = Math.max(0, Math.ceil((o.at + HOLD_MIN * 60000 - Date.now()) / 60000)); return `<div class="hrow">
      <div><b>#${esc(o.no)} · ${esc(o.name)}</b>${o.parent ? ` <span class="kaddon" style="display:inline">add-on to #${esc(o.parentNo)}</span>` : ""} · <b>${peso(o.total)}</b> · ${esc(o.payL)}<br>
        <small>${o.payRef ? `Ref no. <strong class="hraf">${esc(o.payRef)}</strong>` : `<span style="color:#a3170f">No reference yet · cancels by itself in ${left} min</span>`} · ${esc(o.when)} · ordered ${ago(o.at)}${o.phone ? ` · <a href="tel:${esc(String(o.phone).replace(/[^\d+]/g, ""))}">${esc(o.phone)}</a>` : ""}</small><br>
        <small>${(o.lines || []).map((l) => `${esc(l.qty)}× ${esc(l.n)}`).join(", ")}</small></div>
      <div class="hbtns"><button class="btn" data-hconfirm="${esc(o.id)}">Confirm payment</button><button class="btn ghost" data-hcancel="${esc(o.id)}">Cancel</button></div></div>`; }).join("")}</div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-hconfirm],[data-hcancel]"); if (!b || !b.closest("#heldBox")) return;
  const id = b.dataset.hconfirm || b.dataset.hcancel, o = ORD.find((x) => x.id === id); if (!o) return;
  const ok = b.dataset.hconfirm ? "Tap again: money received?" : "Tap again to cancel";
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; const t = b.textContent; b.textContent = ok; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = t; } }, 4000); return; }
  b.disabled = true;
  try {
    const body = b.dataset.hconfirm ? { paid: true, paidVia: o.pay } : { status: "cancelled" };
    const upd = await api(`admin/orders/${encodeURIComponent(id)}`, { method: "PATCH", pass: PASS, body });
    ORD = ORD.map((x) => (x.id === id ? upd : x)); render(seen);
    toast(b.dataset.hconfirm ? `#${upd.no} payment confirmed. Sent to the kitchen` : `#${upd.no} cancelled`);
  } catch (err) { b.disabled = false; toast("Could not save. Try again"); }
});
setInterval(() => { if (ORD.some(held)) renderHeld(ORD.filter(held)); }, 60000); /* keep "cancels in N min" up to date */
function render(prev) {
  renderHeld(ORD.filter(held));
  const ORD_ = ORD.filter((o) => !held(o)); /* everything below leaves out orders still waiting for payment */
  const live = ORD_.filter((o) => o.status !== "cancelled"), sales = live.reduce((s, o) => s + (o.total || 0), 0), paidSum = live.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);
  const open = ORD_.filter((o) => ["new", "prep", "ready"].includes(o.status)), cntOf = (st) => ORD_.filter((o) => o.status === st).length;
  const toCheck = live.filter((o) => !o.paid && o.payRef).length + ORD.filter(held).length;
  const STATS = ROLE === "kitchen" ? [["New", cntOf("new")], ["Preparing", cntOf("prep")], ["Ready", cntOf("ready")], ["Served today", cntOf("done")]]
    : ROLE === "cashier" ? [["Orders", live.length], ["Sales", peso(sales)], ["Collected", peso(paidSum)], ["Not paid", live.filter((o) => !o.paid).length], ["Payments to check", toCheck], ["Still to serve", open.length]]
    : [["Orders", live.length], ["Sales", peso(sales)], ["Collected", peso(paidSum)], ["Still to serve", open.length], ["Payments to check", toCheck], ["Unpaid", live.filter((o) => !o.paid).length]];
  $("#stats").innerHTML = STATS.map(([l, v]) => `<div class="stat"><small>${l}</small><b>${v}</b></div>`).join("");
  /* square tickets, oldest first, like the screens behind a fast-food counter */
  const act = ORD_.filter((o) => ["new", "prep", "ready"].includes(o.status)).sort((a, b) => a.at - b.at);
  const unpaidAll = ORD_.filter((o) => o.status !== "cancelled" && !o.paid).sort((a, b) => a.at - b.at);
  const cnt = { all: act.length, new: 0, prep: 0, ready: 0, unpaid: unpaidAll.length }; act.forEach((o) => cnt[o.status]++);
  $("#kfil").innerHTML = [["all", "All open"], ["new", "New"], ["prep", "Preparing"], ["ready", "Ready"], ...(CAN.pay ? [["unpaid", "Not paid"]] : [])].map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${KF === k}">${l} <b>${cnt[k]}</b></button>`).join("");
  const show = KF === "all" ? act : KF === "unpaid" ? unpaidAll : act.filter((o) => o.status === KF);
  $("#rail").innerHTML = show.map((o) => ocard(o, prev && !prev.has(o.id))).join("") || `<p class="backend">${KF === "all" ? "No open orders. New orders show up here." : "Nothing here."}</p>`;
  const done = ORD_.filter((o) => o.status === "done" || o.status === "cancelled").sort((a, b) => b.at - a.at);
  $("#doneCount").textContent = `(${done.length})`;
  $("#doneGrid").innerHTML = done.map((o) => ocard(o, false)).join("") || '<p class="backend">Nothing yet.</p>';
}
let KF = "all";
$("#kfil").addEventListener("click", (e) => { const b = e.target.closest("[data-f]"); if (!b) return; KF = b.dataset.f; render(seen); });
/* an order with add-ons (#012, #012-2 …): the whole bill and what's still unpaid, so the cashier collects it all at once */
function famLine(o) {
  const root = o.parent ? ORD.find((x) => x.id === o.parent) : o;
  if (!root || !(root.addons || []).length) return "";
  const all = [root, ...root.addons.map((id) => ORD.find((x) => x.id === id)).filter(Boolean)].filter((x) => x.status !== "cancelled" && !held(x));
  const due = all.filter((x) => !x.paid);
  return `<div class="kfam">Whole order #${esc(root.no)}: ${peso(all.reduce((s, x) => s + x.total, 0))} · ${due.length ? `still to pay ${peso(due.reduce((s, x) => s + x.total, 0))} (#${due.map((x) => esc(x.no)).join(", #")})` : "all paid ✓"}</div>`;
}
const NEXT = (o) => ({ new: ["prep", "Start", "▶"], prep: ["ready", "Ready", "✓"], ready: ["done", o.mode === "dine" ? "Served" : "Picked up", "✓✓"] })[o.status];
function ocard(o, isNew) {
  const nx = NEXT(o), viaL = { cash: "cash", card: "card", qrph: "QR Ph", gcash: "GCash", maya: "Maya" }[o.paidVia] || o.paidVia || "";
  const type = o.mode === "dine" ? (o.table ? `Table ${esc(o.table)}` : "Dine-in") : "Take-out";
  const flags = [
    o.paid ? `<span class="kflag" style="background:#e3f4e8;color:#137a3a">Paid${viaL ? " · " + esc(viaL) : ""}</span>` : o.payRef ? `<span class="kflag r">Check ${esc(o.payL)} ref</span>` : `<span class="kflag r">Not paid</span>`,
    o.discount ? `<span class="kflag">Stamp reward</span>` : "",
    o.sp ? `<span class="kflag">${o.sp.type === "pwd" ? "PWD" : "Senior"} −${peso(o.sp.disc)}</span>` : "",
    o.status === "cancelled" ? `<span class="kflag r">${o.expired ? "Cancelled · not paid in time" : "Cancelled"}</span>` : "",
    o.online ? `<span class="kflag">Paid online first</span>` : "",
  ].join("");
  return `<div class="kt s-${o.status} ${isNew ? "fresh" : ""}" data-id="${esc(o.id)}">
    <div class="kh"><span class="kno"${o.parent ? ' style="font-size:21px"' : ""}>#${esc(o.no)}</span><span class="ktype">${type}<small>${o.mode === "dine" ? "" : esc(o.when) + " · "}${clock(o.at)}</small></span></div>
    <div class="kb" ${nx ? `data-st="${nx[0]}" data-o="${esc(o.id)}" title="Tap to mark ${nx[1].toLowerCase()}"` : ""}>
      <div class="kmeta"><b style="color:#231511">${esc(o.name)}</b>${CAN.money ? " · " + peso(o.total) : ""} ${["new", "prep", "ready"].includes(o.status) ? waitTag(o) : ""}</div>
      ${o.parent ? `<div class="kaddon">➕ Add-on to #${esc(o.parentNo)}</div>` : ""}
      ${o.pickDay && o.status !== "cancelled" ? (o.pickDay > UT.dayKey(Date.now()) ? `<div class="kaddon" style="background:#fff1c9;color:#7a4b00">📅 Advance order: ${esc(o.when)}. Don't cook yet</div>` : o.pickDay === UT.dayKey(Date.now()) && o.id.slice(0, 10) !== o.pickDay ? `<div class="kaddon" style="background:#fff1c9;color:#7a4b00">📅 Advance order for today: ${esc(o.when)}</div>` : "") : ""}
      ${CAN.money ? famLine(o) : ""}
      ${CAN.money && o.sameAs && o.sameAs.length && o.status !== "cancelled" ? `<div class="ksame">⚠ ${[["phone", "Same mobile number as"], ["name", "Same name as"]].map(([k, l]) => { const n = o.sameAs.filter((x) => x.by === k).map((x) => "#" + esc(x.no)); return n.length ? `${l} ${n.join(", ")}` : ""; }).filter(Boolean).join(" · ")}. Check it isn't a double order</div>` : ""}
      <ul>${(o.lines || []).map((l) => `<li><b>${esc(l.qty)}× ${esc(l.n)}</b>${(l.o || []).length ? `<small>${l.o.map(esc).join(" · ")}</small>` : ""}</li>`).join("")}</ul>
      ${o.note ? `<div class="kmeta" style="color:#a3170f;font-weight:800">Note: ${esc(o.note)}</div>` : ""}
      ${CAN.money ? `<div>${flags}</div>` : o.status === "cancelled" ? '<div><span class="kflag r">Cancelled</span></div>' : ""}
    </div>
    ${nx ? `<button class="kgo" data-st="${nx[0]}" data-o="${esc(o.id)}">${nx[1]} <span aria-hidden="true">${nx[2]}</span></button>` : ""}
    ${CAN.pay ? `<div class="kf"><button class="pay ${o.paid ? "paid" : "unpaid"}" data-paid="${esc(o.id)}">${o.paid ? "Paid ✓" : "Pay"}</button><button data-rcpt="${esc(o.id)}">Receipt</button><button data-slip="${esc(o.id)}">Slip</button><button data-more="${esc(o.id)}" aria-label="More">⋯</button></div>` : o.status === "done" ? `<div class="kf"><button data-more="${esc(o.id)}">Recall</button></div>` : ""}
  </div>`;
}
/* take payment for an order: payment window, mark paid, print the receipt, open the drawer.
   "r" can be passed in when the payment window was already shown (counter orders). */
async function takePayment(o, r) {
  r = r || (window.PRINT ? await window.PRINT.pay(o) : { paidVia: "cash" });
  if (!r) return null;
  const upd = await api(`admin/orders/${encodeURIComponent(o.id)}`, { method: "PATCH", pass: PASS, body: { paid: true, paidVia: r.paidVia, cashIn: r.cashIn, change: r.change, payNote: r.payNote, sp: r.sp } });
  ORD = ORD.some((x) => x.id === upd.id) ? ORD.map((x) => (x.id === upd.id ? upd : x)) : [upd, ...ORD]; render(seen);
  toast((upd.sp ? `${upd.sp.type === "pwd" ? "PWD" : "Senior"} discount ${peso(upd.sp.disc)}. ` : "") + (r.paidVia === "cash" && upd.change > 0 ? `#${upd.no} paid. Change: ${peso(upd.change)}` : `#${upd.no} paid`));
  if (r.print) window.PRINT.receipt(upd, { kick: r.kick }); else if (r.kick) window.PRINT.kick();
  return upd;
}
/* undo bar after a ticket moves on */
let undoT = 0;
function offerUndo(id, from, label) {
  let bar = document.getElementById("undoBar"); if (!bar) { bar = document.createElement("div"); bar.id = "undoBar"; bar.className = "undo"; document.body.appendChild(bar); }
  bar.innerHTML = `<span>${label}</span><button type="button">Undo</button>`; bar.hidden = false;
  bar.querySelector("button").onclick = async () => { bar.hidden = true; try { const upd = await api(`admin/orders/${encodeURIComponent(id)}`, { method: "PATCH", pass: PASS, body: { status: from } }); ORD = ORD.map((x) => (x.id === id ? upd : x)); render(seen); } catch (e) { toast("Could not undo"); } };
  clearTimeout(undoT); undoT = setTimeout(() => (bar.hidden = true), 6000);
}
/* ⋯ details: phone, payment reference, rating, mark unpaid, cancel */
function moreDialog(o) {
  const M = $("#smodal"), B = $("#smbox"), tel = String(o.phone || "").replace(/[^\d+]/g, "");
  B.innerHTML = `<h2>Order #${esc(o.no)}</h2>
    <p style="margin:0 0 8px"><b>${esc(o.name)}</b>${tel ? ` · <a href="tel:${esc(tel)}">${esc(o.phone)}</a>` : ""} · ${o.mode === "dine" ? (o.table ? "Table " + esc(o.table) : "Dine-in") : "Take-out, " + esc(o.when)}</p>
    ${CAN.money ? `<p class="backend" style="margin:0 0 8px">${esc(o.payL)} · ${o.paid ? "Paid" : "Not paid"} · ${peso(o.total)}</p>` : ""}
    ${o.payRef && !o.paid ? `<div class="refbox">Ref no. <strong>${esc(o.payRef)}</strong>. Match it in your ${esc(o.payL)} app, then tap Pay.</div>` : ""}
    ${o.discount ? `<div class="refbox">Stamp card reward −${peso(o.discount)}. Ask to see the number ${esc(o.phone)} before serving.</div>` : ""}
    ${o.sp ? `<p>${o.sp.type === "pwd" ? "PWD" : "Senior citizen"} discount −${peso(o.sp.disc)} · ID ${esc(o.sp.idNo)}${o.sp.name ? " · " + esc(o.sp.name) : ""}</p>` : ""}
    ${o.rating ? `<p>Rated ${"★".repeat(o.rating.stars)}${"☆".repeat(5 - o.rating.stars)}${o.rating.comment ? ` · “${esc(o.rating.comment)}”` : ""}</p>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px">
      ${o.paid && CAN.pay ? `<button class="btn ghost" id="mUnpaid">Mark unpaid</button>` : ""}
      ${["new", "prep", "ready"].includes(o.status) && CAN.cancel ? `<button class="btn ghost" id="mCancel" style="color:#a3170f">Cancel order</button>` : ""}
      ${o.status === "done" ? `<button class="btn ghost" id="mBack">Move back to Ready</button>` : ""}
      <button class="btn" id="mClose">Close</button></div>`;
  M.hidden = false;
  const patch = async (body, msg) => { try { const upd = await api(`admin/orders/${encodeURIComponent(o.id)}`, { method: "PATCH", pass: PASS, body }); ORD = ORD.map((x) => (x.id === o.id ? upd : x)); render(seen); M.hidden = true; toast(msg); if (body.status) document.dispatchEvent(new Event("stock-changed")); } catch (e) { toast("Could not save"); } };
  $("#mClose").onclick = () => (M.hidden = true);
  const c = $("#mCancel"); if (c) c.onclick = () => { if (c.dataset.sure !== "1") { c.dataset.sure = "1"; c.textContent = "Tap again to cancel"; return; } patch({ status: "cancelled" }, "Order cancelled"); };
  const u = $("#mUnpaid"); if (u) u.onclick = () => patch({ paid: false }, "Marked unpaid");
  const bk = $("#mBack"); if (bk) bk.onclick = () => patch({ status: "ready" }, "Moved back to Ready");
}
const onTicket = async (e) => {
  const b = e.target.closest("[data-st],[data-paid],[data-rcpt],[data-slip],[data-more]"); if (!b) return;
  if (b.dataset.more) { const o = ORD.find((x) => x.id === b.dataset.more); if (o) moreDialog(o); return; }
  b.disabled = true;
  try {
    let id, body;
    if (b.dataset.st) { id = b.dataset.o; body = { status: b.dataset.st }; const o = ORD.find((x) => x.id === id); if (o) b.__from = o.status; }
    else if (b.dataset.paid) {
      id = b.dataset.paid; const o = ORD.find((x) => x.id === id);
      if (o.paid) { b.disabled = false; return moreDialog(o); }
      else { await takePayment(o); b.disabled = false; return; }
    }
    else if (b.dataset.rcpt) { const o = ORD.find((x) => x.id === b.dataset.rcpt); b.disabled = false; if (o && window.PRINT) window.PRINT.receipt(o); return; }
    else if (b.dataset.slip) { const o = ORD.find((x) => x.id === b.dataset.slip); b.disabled = false; if (o && window.PRINT) window.PRINT.slip(o); return; }
    else return;
    const upd = await api(`admin/orders/${encodeURIComponent(id)}`, { method: "PATCH", pass: PASS, body });
    ORD = ORD.map((x) => (x.id === id ? upd : x)); render(seen);
    if (body.status) { document.dispatchEvent(new Event("stock-changed")); if (b.__from) offerUndo(id, b.__from, `#${upd.no} ${{ prep: "started", ready: "is ready", done: upd.mode === "dine" ? "served" : "picked up" }[body.status] || "updated"}`); }
  } catch (err) { toast("Could not save. Try again"); b.disabled = false; }
};
$("#rail").addEventListener("click", onTicket);
$("#doneGrid").addEventListener("click", onTicket);

function renderSide() {
  /* the menu list is drawn first so a problem in any other box can't leave it empty */
  try { const items = (UT.menu && UT.menu.items) || M; SET.soldOut = SET.soldOut || {}; SET.photos = SET.photos || {};
  $("#mlist").innerHTML = items.map((m) => `<div class="mrow"><div class="th">${pic(m, SET.photos)}</div><div><strong>${esc(/^[RCB]\d$/.test(m.id) ? m.id + " " : "")}${esc(m.n)}</strong><br><label class="up">Upload photo<input type="file" accept="image/*" data-photo="${m.id}"></label>${SET.photos && SET.photos[m.id] ? ` · <button class="linkb" data-unphoto="${m.id}" style="font-size:13px">Remove</button>` : ""}</div><label class="sw"><input type="checkbox" data-sold="${m.id}" ${SET.soldOut[m.id] ? "checked" : ""}> Sold out</label>${(SET.autoSoldOut || {})[m.id] ? '<span class="chipst out" style="grid-column:2/-1;justify-self:start">Out of stock, hidden from customers until you restock</span>' : ""}</div>`).join("");
  } catch (e) { console.error("menu list", e); $("#mlist").innerHTML = '<p class="backend">Could not show the menu list. <button class="linkb" id="mlRetry">Try again</button></p>'; }
  const el = (id) => document.getElementById(id), setv = (id, v) => { const x = el(id); if (x && document.activeElement !== x) x.value = v; }, setc = (id, v) => { const x = el(id); if (x) x.checked = v; };
  try {
    setc("accepting", SET.accepting !== false); setv("waitIn", SET.wait || ""); setv("promoIn", SET.promo || "");
    const rw = SET.rewards || {}; setc("rwOn", rw.on !== false);
    for (const [id, k] of [["rwNeed", "needed"], ["rwMin", "minSpend"], ["rwVal", "value"]]) setv(id, rw[k] ?? "");
    setc("vatReg", !!SET.vat); setc("tablesOn", !!SET.tables);
    const tt = el("tablesTxt"); if (tt) tt.textContent = SET.tables ? "On: dine-in customers are asked for their table number at checkout, and the menu shows \"You're at table 5\" after scanning a table code." : "Off: no table question at checkout and no table label on the menu. If someone scans a table code, the number is still sent with the order.";
    const bz = SET.biz || {}; for (const [id, k] of [["bzTrade", "trade"], ["bzOwner", "owner"], ["bzAddr", "address"], ["bzTin", "tin"], ["bzBranch", "branch"], ["bzPhone", "phone"]]) setv(id, bz[k] || "");
  } catch (e) { console.error("settings", e); }
}
$("#mlist").addEventListener("change", async (e) => {
  const t = e.target;
  if (t.dataset.sold) { const so = { ...SET.soldOut }; if (t.checked) so[t.dataset.sold] = true; else delete so[t.dataset.sold]; try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { soldOut: so } }); toast(t.checked ? "Marked sold out" : "Back on the menu"); } catch (err) { toast("Could not save"); t.checked = !t.checked; } }
  else if (t.dataset.photo && t.files[0]) { try { toast("Uploading photo…"); const data = await shrink(t.files[0]); SET = await api(`admin/photo/${t.dataset.photo}`, { method: "PUT", pass: PASS, body: { data } }); renderSide(); toast("Photo updated on the menu"); } catch (err) { toast(err.code === "too_big" ? "That photo is too large" : "Could not use that photo"); } }
});
$("#mlist").addEventListener("click", async (e) => { if (e.target.id === "mlRetry") { $("#mlist").innerHTML = '<p class="backend">Loading…</p>'; loadState(); return; } const b = e.target.closest("[data-unphoto]"); if (!b) return; try { SET = await api(`admin/photo/${b.dataset.unphoto}`, { method: "DELETE", pass: PASS }); renderSide(); toast("Photo removed"); } catch (err) { toast("Could not remove"); } });
function shrink(file) { return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const s = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.8)); }; img.onerror = rej; img.src = u; }); }

$("#mkQR").onclick = () => {
  const n = Math.max(1, Math.min(100, parseInt($("#nTables").value) || 0)), base = location.origin + "/";
  $("#qrlink").textContent = "Links to " + base; const g = $("#qrgrid"); g.innerHTML = "";
  for (let i = 1; i <= n; i++) { const c = document.createElement("div"); c.className = "qrc"; c.innerHTML = `<small>Uncle Tenders</small><div class="q"></div><strong>Table ${i}</strong><small>Scan to order and pay</small>`; g.appendChild(c); const q = qrcode(0, "M"); q.addData(base + "#table-" + i); q.make(); c.querySelector(".q").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
  $("#qrsec").hidden = false; $("#qrsec").scrollIntoView({ behavior: "smooth" });
};
/* auto-login when the passcode is remembered in this tab (runs last, after everything above is defined) */
if (PASS) { const r = await login(PASS); if (r === "ok") start(); else { ss.set(""); PASS = ""; } }
})();
