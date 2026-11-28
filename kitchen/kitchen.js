/* Kitchen (owner) view. Every request carries the passcode; the server checks it against OWNER_PASS. */
(async () => {
const { esc, peso, pic, api, dayKey, clock } = UT;
const $ = (s) => document.querySelector(s);
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove("on"), 2400); }
const ss = { get() { try { return sessionStorage.getItem("ut-pass") || ""; } catch (e) { return ""; } }, set(v) { try { v ? sessionStorage.setItem("ut-pass", v) : sessionStorage.removeItem("ut-pass"); } catch (e) {} } };
const STATUS = [["new", "New"], ["prep", "Preparing"], ["ready", "Ready"], ["done", "Completed"]];

await UT.load();
const M = UT.menu.items, byId = UT.byId;
let PASS = ss.get(), ORD = [], SET = { accepting: true, soldOut: {}, photos: {} }, seen = null, audio = null, timer = null, DAY = dayKey(Date.now());

async function login(p) {
  try { await api("admin/check", { pass: p }); return "ok"; }
  catch (e) { return e.code === "setup" ? "setup" : e.status === 401 ? "bad" : "down"; }
}
$("#gateForm").onsubmit = async (e) => {
  e.preventDefault(); const p = $("#pass").value; if (!p) return;
  const b = $("#unlock"); b.disabled = true; b.textContent = "Checking…";
  const r = await login(p); b.disabled = false; b.textContent = "Open kitchen view";
  const msg = { bad: "That passcode didn't match", setup: "The passcode isn't set up yet. Add OWNER_PASS in Netlify (see README).", down: "Can't reach the server. Check the connection." }[r];
  $("#passErr").textContent = msg || ""; $("#f-pass").classList.toggle("bad", r !== "ok");
  if (r === "ok") { PASS = p; ss.set(p); start(); }
};
$("#lock").onclick = () => { ss.set(""); PASS = ""; clearTimeout(timer); location.reload(); };

async function start() {
  $("#gate").hidden = true; $("#dash").hidden = false; $("#lock").hidden = false; $("#tabs").hidden = false;
  window.KITCHEN = { pass: PASS, toast }; document.dispatchEvent(new Event("kitchen-ready"));
  $("#day").value = DAY; $("#day").max = dayKey(Date.now());
  await loadState(); loop();
  setInterval(loadState, 60000);
  setInterval(() => { if (lastOk) $("#sync").textContent = `Live · checked ${Math.max(0, Math.round((Date.now() - lastOk) / 1000))}s ago`; }, 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loadOrders(); });
  addEventListener("focus", () => loadOrders());
  addEventListener("online", () => loadOrders());
}
/* check for new orders every 3 s while the page is on screen, every 10 s in a background tab */
let lastOk = 0, inflight = false;
function loop() { clearTimeout(timer); loadOrders().finally(() => { timer = setTimeout(loop, document.hidden ? 10000 : 3000); }); }
if (PASS) { const r = await login(PASS); if (r === "ok") start(); else { ss.set(""); PASS = ""; } }

async function loadState() { try { SET = await api("state"); renderSide(); } catch (e) {} }
async function loadOrders() {
  if (inflight) return; inflight = true;
  try {
    const r = await api(`admin/orders?day=${encodeURIComponent(DAY)}`, { pass: PASS });
    const list = r.orders || [];
    const isToday = DAY === dayKey(Date.now());
    if (seen && isToday) { const fresh = list.filter((o) => !seen.has(o.id)); if (fresh.length) { toast(`New order #${fresh[0].no}${fresh[0].table ? " · table " + fresh[0].table : ""}`); beep(); } }
    const prev = seen; seen = new Set(list.map((o) => o.id)); ORD = list;
    lastOk = Date.now(); $("#sync").textContent = "Live · checked just now"; $("#banner").innerHTML = "";
    render(prev);
  } catch (e) {
    if (e.status === 401) { ss.set(""); location.reload(); return; }
    $("#banner").innerHTML = `<div class="err-banner">Can't reach the server. Orders may be out of date. Retrying…</div>`;
  } finally { inflight = false; }
}
function beep() { if (!audio || !$("#sound").checked) return; try { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.7); o.start(); o.stop(audio.currentTime + 0.7); } catch (e) {} }
$("#sound").onchange = (e) => { if (e.target.checked && !audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); beep(); } catch (err) {} } };
$("#day").onchange = (e) => { DAY = e.target.value || dayKey(Date.now()); seen = null; $("#dayTitle").textContent = DAY === dayKey(Date.now()) ? "Today's orders" : `Orders for ${DAY}`; loadOrders(); };
$("#accepting").onchange = async (e) => { try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { accepting: e.target.checked } }); toast(e.target.checked ? "Taking online orders" : "Online orders paused"); } catch (err) { toast("Could not save"); e.target.checked = !e.target.checked; } };

const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : Math.floor(m / 60) + " h " + (m % 60) + " min ago"; };
function render(prev) {
  const live = ORD.filter((o) => o.status !== "cancelled"), sales = live.reduce((s, o) => s + (o.total || 0), 0), paidSum = live.filter((o) => o.paid).reduce((s, o) => s + o.total, 0);
  $("#stats").innerHTML = [["Orders", live.length], ["Sales", peso(sales)], ["Collected", peso(paidSum)], ["Still to serve", ORD.filter((o) => ["new", "prep", "ready"].includes(o.status)).length], ["Payments to check", live.filter((o) => !o.paid && o.payRef).length], ["Unpaid", live.filter((o) => !o.paid).length]].map(([l, v]) => `<div class="stat"><small>${l}</small><b>${v}</b></div>`).join("");
  $("#rail").innerHTML = STATUS.map(([k, l]) => {
    const list = k === "done" ? ORD.filter((o) => o.status === "done" || o.status === "cancelled") : ORD.filter((o) => o.status === k);
    if (k !== "done") list.sort((a, b) => a.at - b.at);
    return `<div class="col"><h3>${l}<span>${list.length}</span></h3>${list.map((o) => ocard(o, prev && !prev.has(o.id))).join("") || `<p class="backend" style="padding:0 4px">${k === "new" ? "New orders show up here." : "Nothing here."}</p>`}</div>`;
  }).join("");
  const cnt = {}; live.forEach((o) => (o.lines || []).forEach((l) => (cnt[l.id] = (cnt[l.id] || 0) + (l.qty || 0))));
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6), mx = (top[0] && top[0][1]) || 1;
  $("#best").innerHTML = top.length ? top.map(([id, q]) => `<div class="brow"><span>${esc((byId[id] && byId[id].n) || id)}</span><div><div class="b" style="width:${Math.max(6, (q / mx) * 100)}%"></div></div><span class="num">${q}</span></div>`).join("") : '<p class="backend">No orders yet.</p>';
}
function ocard(o, isNew) {
  const nx = { new: ["prep", "Start preparing"], prep: ["ready", "Mark ready"], ready: ["done", o.mode === "dine" ? "Served" : "Picked up"] }[o.status];
  const color = o.status === "cancelled" ? "opacity:.55;border-top-color:#888" : o.status === "ready" ? "border-top-color:#137a3a" : o.status === "prep" ? "border-top-color:#f6b62b" : "";
  const tel = String(o.phone || "").replace(/[^\d+]/g, "");
  return `<div class="oc ${isNew ? "new" : ""}" style="${color}"><div class="h"><span>${o.mode === "dine" ? `<span class="tblno">Table ${esc(o.table)}</span>` : '<span class="tblno to">Take-out</span>'} #${esc(o.no)}</span><span class="num">${peso(o.total)}</span></div>
  <div class="m">${o.mode === "dine" ? "" : esc(o.when) + " · "}${clock(o.at)} · ${ago(o.at)}</div>
  <div><strong>${esc(o.name)}</strong>${tel ? ` · <a href="tel:${esc(tel)}">${esc(o.phone)}</a>` : ""}</div>
  <ul>${(o.lines || []).map((l) => `<li><strong>${esc(l.qty)}× ${esc(l.n)}</strong>${(l.o || []).length ? `<small>${l.o.map(esc).join("<br>")}</small>` : ""}</li>`).join("")}</ul>
  ${o.note ? `<div class="m">Note: ${esc(o.note)}</div>` : ""}
  <div>${esc(o.payL)} · <span class="${o.paid ? "paid" : "unpaid"}">${o.paid ? "Paid" : o.payRef ? "Check payment" : "Not paid"}</span>${o.status === "cancelled" ? " · Cancelled" : ""}</div>
  ${o.payRef && !o.paid ? `<div class="refbox">Ref no. <strong>${esc(o.payRef)}</strong>. Match it in your ${esc(o.payL)} app, then mark paid.</div>` : ""}
  <div class="acts">${nx ? `<button class="btn" data-st="${nx[0]}" data-o="${esc(o.id)}">${nx[1]}</button>` : ""}<button class="btn ghost" data-paid="${esc(o.id)}" style="background:#fff;color:#231511">${o.paid ? "Mark unpaid" : "Mark paid"}</button>${o.status === "new" ? `<button class="btn ghost" data-st="cancelled" data-o="${esc(o.id)}" style="background:#fff;color:#a3170f">Cancel</button>` : ""}</div></div>`;
}
$("#rail").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return; b.disabled = true;
  try {
    let id, body;
    if (b.dataset.st) { id = b.dataset.o; body = { status: b.dataset.st }; }
    else if (b.dataset.paid) { id = b.dataset.paid; const o = ORD.find((x) => x.id === id); body = { paid: !o.paid }; }
    else return;
    const upd = await api(`admin/orders/${encodeURIComponent(id)}`, { method: "PATCH", pass: PASS, body });
    ORD = ORD.map((x) => (x.id === id ? upd : x)); render(seen);
    if (body.status) document.dispatchEvent(new Event("stock-changed"));
  } catch (err) { toast("Could not save. Try again"); b.disabled = false; }
});

function renderSide() {
  $("#accepting").checked = SET.accepting !== false;
  $("#mlist").innerHTML = M.map((m) => `<div class="mrow"><div class="th">${pic(m, SET.photos)}</div><div><strong>${esc(/^[RCB]\d$/.test(m.id) ? m.id + " " : "")}${esc(m.n)}</strong><br><label class="up">Upload photo<input type="file" accept="image/*" data-photo="${m.id}"></label>${SET.photos && SET.photos[m.id] ? ` · <button class="linkb" data-unphoto="${m.id}" style="font-size:13px">Remove</button>` : ""}</div><label class="sw"><input type="checkbox" data-sold="${m.id}" ${SET.soldOut[m.id] ? "checked" : ""}> Sold out</label></div>`).join("");
}
$("#mlist").addEventListener("change", async (e) => {
  const t = e.target;
  if (t.dataset.sold) { const so = { ...SET.soldOut }; if (t.checked) so[t.dataset.sold] = true; else delete so[t.dataset.sold]; try { SET = await api("admin/settings", { method: "PUT", pass: PASS, body: { soldOut: so } }); toast(t.checked ? "Marked sold out" : "Back on the menu"); } catch (err) { toast("Could not save"); t.checked = !t.checked; } }
  else if (t.dataset.photo && t.files[0]) { try { toast("Uploading photo…"); const data = await shrink(t.files[0]); SET = await api(`admin/photo/${t.dataset.photo}`, { method: "PUT", pass: PASS, body: { data } }); renderSide(); toast("Photo updated on the menu"); } catch (err) { toast(err.code === "too_big" ? "That photo is too large" : "Could not use that photo"); } }
});
$("#mlist").addEventListener("click", async (e) => { const b = e.target.closest("[data-unphoto]"); if (!b) return; try { SET = await api(`admin/photo/${b.dataset.unphoto}`, { method: "DELETE", pass: PASS }); renderSide(); toast("Photo removed"); } catch (err) { toast("Could not remove"); } });
function shrink(file) { return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file); img.onload = () => { const s = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.8)); }; img.onerror = rej; img.src = u; }); }

$("#mkQR").onclick = () => {
  const n = Math.max(1, Math.min(100, parseInt($("#nTables").value) || 0)), base = location.origin + "/";
  $("#qrlink").textContent = "Links to " + base; const g = $("#qrgrid"); g.innerHTML = "";
  for (let i = 1; i <= n; i++) { const c = document.createElement("div"); c.className = "qrc"; c.innerHTML = `<small>Uncle Tenders</small><div class="q"></div><strong>Table ${i}</strong><small>Scan to order and pay</small>`; g.appendChild(c); const q = qrcode(0, "M"); q.addData(base + "#table-" + i); q.make(); c.querySelector(".q").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
  $("#qrsec").hidden = false; $("#qrsec").scrollIntoView({ behavior: "smooth" });
};
})();
