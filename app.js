/* Customer menu. Talks to /api (Cloudflare Worker, see worker/). Menu data comes from /menu.json. */
(async () => {
const { esc, peso, pic, api, fmt, mnl, dayKey } = UT;
const $ = (s) => document.querySelector(s);
const ls = { get(k, d) { try { const v = localStorage.getItem("ut-" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem("ut-" + k, JSON.stringify(v)); } catch (e) {} } };
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove("on"), 2200); }

try { await UT.load(); } catch (e) { $("#menu").innerHTML = '<div class="empty"><h3>The menu could not load</h3><p>Check your connection and refresh the page.</p></div>'; return; }
const TL = window.LANG === "tl";
const MENU = UT.menu, SHOP = MENU.shop, M = MENU.items.filter((m) => !m.hidden), byId = UT.byId, FLAVORS = MENU.flavors;
const flavorsFor = (m) => (m.flSet ? FLAVORS.filter((f) => (MENU.flavorGroup || {})[f] === m.flSet) : FLAVORS);
const CATS = MENU.categories.map((c) => [c[0], (TL && c[3]) || c[1], (TL && c[4]) || c[2]]);
const desc = (m) => (TL && m.d_tl) || m.d;
const DIPS = MENU.dips.map((d) => d[0]);
const STATUS = [["new", "Received"], ["prep", "Preparing"], ["ready", "Ready"], ["done", "Completed"]];
const bundles = M.filter((m) => m.pcs >= 7);
const bestPP = Math.min(...bundles.map((m) => m.p / m.pcs));

let SET = { accepting: true, soldOut: {}, autoSoldOut: {}, outFlavors: [], outDips: [], popular: { best: [], today: null }, photos: {}, promo: "", wait: 0, rewards: { on: false, needed: 10, minSpend: 150, value: 175 } }, online = true;
const isOut = (id) => !!(SET.soldOut[id] || (SET.autoSoldOut || {})[id]);
let CARD = null, useReward = false;
const normPhone = (p) => { const d = String(p || "").replace(/[^\d]/g, ""); if (/^639\d{9}$/.test(d)) return "0" + d.slice(2); return /^09\d{9}$/.test(d) ? d : ""; };
let cart = ls.get("cart", []).filter((l) => byId[l.id]);
let mode = ls.get("mode", "dine"), table = "", tableLocked = false;
if (mode !== "dine" && mode !== "takeout") mode = "dine";
const readHash = () => { const m = location.hash.match(/^#table-(\w{1,6})$/); if (m) { table = m[1]; tableLocked = true; mode = "dine"; ls.set("table", { t: table, at: Date.now() }); } };
readHash();
if (!table) { const t = ls.get("table", null); if (t && Date.now() - t.at < 4 * 3600e3) table = t.t; }

const lineTotal = (l) => byId[l.id].p * l.qty;
const total = () => cart.reduce((s, l) => s + lineTotal(l), 0);
const count = () => cart.reduce((s, l) => s + l.qty, 0);
const needs = (l) => { const m = byId[l.id]; return (m.fl && (l.fl || []).length !== m.fl) || (m.dp && Object.values(l.dp || {}).reduce((a, b) => a + b, 0) !== m.dp); };
const keyOf = (l) => JSON.stringify([l.id, l.fl || [], l.dp || {}, l.note || ""]);
const P = (m) => pic(m, SET.photos);
function addLine(l) { const k = keyOf(l); const f = cart.find((x) => keyOf(x) === k); if (f) f.qty += l.qty; else cart.push(l); save(); const b = $("#openCart"); b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
function save() { ls.set("cart", cart); renderBadges(); }

/* pop-ups: plain fixed layers, because the built-in dialog element misplaces on some iPhones */
const isShown = (el) => !el.hidden;
let zTop = 60;
function openM(el) { el.style.zIndex = ++zTop; el.hidden = false; document.body.classList.add("locked"); }
function closeM(el) { if (!el || el.hidden) return; el.hidden = true; if (!document.querySelector(".modal:not([hidden])")) document.body.classList.remove("locked"); el.dispatchEvent(new Event("close")); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const o = [...document.querySelectorAll(".modal:not([hidden])")].pop(); if (o) closeM(o); } });


/* hours, ticker */
function renderStatus() { const o = UT.isOpen(), s = $("#status"); s.classList.toggle("closed", !o); s.lastElementChild.textContent = o ? `Open until ${fmt(SHOP.closeMinutes)}` : `Closed, opens ${fmt(SHOP.openMinutes)}`; $("#hours").textContent = `Open daily ${fmt(SHOP.openMinutes)} to ${fmt(SHOP.closeMinutes)}`; $("#fHours").textContent = `Daily, ${fmt(SHOP.openMinutes)} to ${fmt(SHOP.closeMinutes)}`; renderSocial(); renderMap(); }
/* Find us: Google Maps embed, route from the customer's location, and directions links (no API key needed) */
const MAP = { mode: "driving", from: null }, SHOP_PIN = "17.3662888,120.4825097"; /* Uncle Tenders on Google Maps */
const pinOf = () => (SHOP.pin && /^-?\d+\.\d+,-?\d+\.\d+$/.test(SHOP.pin) ? SHOP.pin : SHOP_PIN);
function mapDest() { return pinOf(); }
function mapAddr() { return SHOP.address || "Poblacion Sur, Santa Maria, 2705 Ilocos Sur"; }
function renderMap() {
  const f = $("#mapFrame"); if (!f) return;
  const dest = pinOf(), E = encodeURIComponent;
  const dirflg = { driving: "d", "two-wheeler": "d", walking: "w", transit: "r" }[MAP.mode] || "d";
  const src = MAP.from ? `https://maps.google.com/maps?saddr=${E(MAP.from)}&daddr=${E("Uncle Tenders@" + dest)}&dirflg=${dirflg}&output=embed` : `https://maps.google.com/maps?q=${E(dest + " (Uncle Tenders)")}&z=17&output=embed`;
  window.FINDUS = { pin: dest, mode: MAP.mode };
  f.dataset.src = src; /* the Google map is only the backup for phones that can't show the 3D map */
  if (f.closest(".mapbox").classList.contains("nomap3d") && f.getAttribute("src") !== src) f.setAttribute("src", src);
  $("#addrTxt").textContent = mapAddr(); const fa = $("#fAddr"); if (fa) fa.textContent = mapAddr();
  $("#dirLink").href = `https://www.google.com/maps/dir/?api=1&destination=${E(mapDest())}&travelmode=${MAP.mode}`;
  $("#wazeLink").href = `https://waze.com/ul?ll=${E(pinOf())}&navigate=yes`;
  document.querySelectorAll(".tmodes [data-tm]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tm === MAP.mode));
}
document.querySelector(".tmodes").addEventListener("click", (e) => { const b = e.target.closest("[data-tm]"); if (!b || MAP.mode === b.dataset.tm) return; MAP.mode = b.dataset.tm; renderMap(); document.dispatchEvent(new Event("findus-mode")); });
$("#myRoute").onclick = () => {
  if (window.MAP3D && window.MAP3D.ok) return window.MAP3D.showRoute();
  const msg = $("#routeMsg");
  if (!navigator.geolocation) { msg.textContent = "This phone can't share its location here. Use Directions in Google Maps."; return; }
  msg.textContent = "Finding where you are…"; $("#myRoute").disabled = true;
  navigator.geolocation.getCurrentPosition((p) => {
    MAP.from = `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`; $("#myRoute").disabled = false;
    msg.textContent = "Here's your route. Tap Directions in Google Maps for turn-by-turn navigation."; renderMap();
    $("#mapFrame").scrollIntoView({ behavior: "smooth", block: "center" });
  }, (err) => {
    $("#myRoute").disabled = false;
    msg.textContent = err && err.code === 1 ? "Location is turned off for this page. Allow it in your browser, or use Directions in Google Maps." : "Couldn't find your location. Use Directions in Google Maps instead.";
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
};
/* Instagram and Facebook links (set in the kitchen Menu tab) */
function renderSocial() {
  const OLD_FB = "https://www.facebook.com/uncletenders", NEW_FB = "https://www.facebook.com/share/18Tdt9rLy5/";
  const ig = String(SHOP.instagram && SHOP.instagram !== "uncletenders" ? SHOP.instagram : "uncle.tenders").replace(/^@/, "");
  const fb = !SHOP.facebook || SHOP.facebook === OLD_FB ? NEW_FB : SHOP.facebook;
  const slug = (fb.match(/facebook\.com\/([^/?#]+)/) || [])[1], fbName = slug && !/^(share|profile\.php|people|pages)$/.test(slug) ? slug : "Uncle Tenders";
  const IG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="4.3" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="17.6" cy="6.4" r="1.4" fill="currentColor"/></svg>';
  const FB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.6 21.5v-8h2.7l.4-3.2h-3.1V8.3c0-.9.3-1.6 1.6-1.6h1.7V3.9c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2v2.3H7.6v3.2h2.7v8z"/></svg>';
  const html = `<a class="soc" href="https://www.instagram.com/${encodeURIComponent(ig)}/" target="_blank" rel="noopener">${IG}<span data-notr>@${esc(ig)}</span></a><a class="soc" href="${esc(fb)}" target="_blank" rel="noopener">${FB}<span data-notr>${esc(fbName)}</span></a>`;
  document.querySelectorAll(".socials").forEach((el) => (el.innerHTML = html));
}
$("#tick").innerHTML = [...Array(2)].map(() => ["Barkada Box · 30 pcs, 4 flavors · ₱1,150", "Rice meals from ₱175", "15-pc Bundle · ₱37 per piece", "Order right from your table", "Pay at the counter or with GCash and Maya", "Watch your order go from fryer to table"].map((t) => `<span>${t}</span>`).join("")).join("");

/* dine-in / take-out */
function setMode(m) { mode = m; ls.set("mode", m); document.querySelectorAll(".hero .modes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === m)); $("#tablePill").innerHTML = table && m === "dine" ? `<span class="pill tbl">You're at table ${esc(table)}</span>` : ""; }
document.querySelectorAll(".hero .modes button").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

/* menu */
function card(m) {
  const inC = cart.filter((l) => l.id === m.id).reduce((s, l) => s + l.qty, 0), simple = !m.fl && !m.dp, out = !!isOut(m.id);
  const pp = m.pcs >= 7 ? `<span class="pp">${peso(Math.round(m.p / m.pcs))} per piece</span>` : "";
  const pop = SET.popular || {};
  const tag = pop.today === m.id ? "Most ordered today" : (pop.best || []).includes(m.id) ? "Best seller" : m.pcs >= 7 && m.p / m.pcs === bestPP ? "Best value per piece" : m.tag || "";
  const ctl = out ? `<button class="add" disabled>Sold out</button>` : simple && inC ? `<div class="mini"><button data-dec="${m.id}" aria-label="Remove one ${esc(m.n)}">−</button><span>${inC}</span><button data-inc="${m.id}" aria-label="Add one ${esc(m.n)}">+</button></div>` : `<button class="add" data-open="${m.id}" aria-label="Add ${esc(m.n)}">${simple ? "+ Add" : "Choose"}</button>`;
  return `<article class="card" id="i-${m.id}"><button class="art" data-open="${out ? "" : m.id}" tabindex="-1" aria-hidden="true">${P(m)}${out ? '<span class="soldtag">Sold out</span>' : ""}</button>${/^[RCB]/.test(m.id) ? `<span class="code">${m.id === "BK" ? "Barkada" : m.id}</span>` : ""}<div class="body">${inC && !simple ? `<span class="incart">${inC} in order</span>` : tag ? `<span class="tag">${esc(tag)}</span>` : ""}<h3 data-notr>${esc(m.n)}</h3><p class="d">${esc(desc(m))}</p><div class="row"><div><div class="price">${peso(m.p)}</div>${pp}</div>${ctl}</div></div></article>`;
}
function renderMenu() {
  const q = $("#q").value.trim().toLowerCase(); let html = "";
  const best = ((SET.popular || {}).best || []).map((id) => byId[id]).filter((m) => m && !m.hidden);
  if (!q && best.length) html += `<section class="cat" id="best" data-c="best"><div class="chead"><h2>Best sellers</h2><p>What everyone's ordering this week</p></div><div class="grid">${best.map(card).join("").replace(/id="i-/g, 'id="b-')}</div></section>`;
  for (const [c, t, s] of CATS) { const items = M.filter((m) => m.c === c && (!q || (m.n + " " + m.d + " " + (m.d_tl || "") + " " + m.id + " " + t).toLowerCase().includes(q))); if (!items.length) continue; html += `<section class="cat" id="${c}" data-c="${c}"><div class="chead"><h2>${esc(t)}</h2><p>${esc(s)}</p></div><div class="grid">${items.map(card).join("")}</div></section>`; }
  $("#menu").innerHTML = html || `<div class="empty"><h3>Nothing called “${esc(q)}” yet</h3><p>Try chicken, fries, mac or Coke.</p></div>`;
  $("#cats").innerHTML = [...(html.includes('id="best"') ? [["best", "Best sellers"]] : []), ...CATS].filter(([c]) => html.includes(`id="${c}"`)).map(([c, t]) => `<a href="#${c}" data-c="${c}">${esc(t)}</a>`).join("");
  spy();
}
$("#q").addEventListener("input", renderMenu);
let io;
function spy() { if (io) io.disconnect(); io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const c = e.target.dataset.c; document.querySelectorAll(".cats a").forEach((a) => { const on = a.dataset.c === c; a.classList.toggle("on", on); if (on) { const p = a.parentElement; p.scrollTo({ left: a.offsetLeft - p.offsetLeft - 12, behavior: "smooth" }); } }); } }, { rootMargin: "-45% 0px -50% 0px" }); document.querySelectorAll("section.cat").forEach((s) => io.observe(s)); }
$("#menu").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.inc) { addLine({ id: b.dataset.inc, qty: 1 }); renderMenu(); toast("Added"); }
  else if (b.dataset.dec) { const l = cart.find((x) => x.id === b.dataset.dec); if (l) { l.qty--; if (!l.qty) cart.splice(cart.indexOf(l), 1); } save(); renderMenu(); }
  else if (b.dataset.open) { const m = byId[b.dataset.open]; if (!m.fl && !m.dp) { addLine({ id: m.id, qty: 1 }); renderMenu(); toast(`${m.n} added`); } else openSheet(m.id); }
});
function renderBadges() { const n = count(), t = total(); $("#cartCount").textContent = n; $("#cartTotal").textContent = peso(t); $("#bar").classList.toggle("show", n > 0); $("#barL").textContent = `View order · ${n} item${n === 1 ? "" : "s"}`; $("#barR").textContent = peso(t); }

/* item sheet */
let S = null;
function openSheet(id, idx) { const src = idx != null ? cart[idx] : null; S = { id, idx, qty: src ? src.qty : 1, fl: src ? [...(src.fl || [])] : [], dp: src ? { ...(src.dp || {}) } : {}, note: src ? src.note || "" : "" }; $("#sTitle").textContent = byId[id].n; drawSheet(); openM($("#sheet")); }
function drawSheet() {
  const m = byId[S.id], dl = m.dipList || DIPS, dsum = Object.values(S.dp).reduce((a, b) => a + b, 0);
  let h = `<div class="sart">${P(m)}</div><p style="margin:0;color:var(--mute)">${esc(desc(m))} · <strong style="color:var(--red)">${peso(m.p)}</strong></p>`;
  if (m.fl) {
    /* flavors come in two groups; some items only allow one group (R2 House favorites, R3 Signature) */
    const FG = MENU.flavorGroup || {}, chip = (f) => { const o = (SET.outFlavors || []).includes(f); return `<button class="chip" data-fl="${esc(f)}" aria-pressed="${S.fl.includes(f)}" ${o && !S.fl.includes(f) ? "disabled" : ""}><span data-notr>${esc(f)}</span>${o ? " · <small>out</small>" : ""}</button>`; };
    const allowed = flavorsFor(m), groups = [["hf", "House favorites"], ["sf", "Signature flavors"]].map(([k, l]) => [l, allowed.filter((f) => FG[f] === k)]).filter(([, l]) => l.length), rest = allowed.filter((f) => !FG[f]);
    const what = m.flSet === "hf" ? "House Favorite flavor" : m.flSet === "sf" ? "Signature flavor" : "flavor";
    h += `<div class="grp"><h4>${m.fl > 1 ? `Pick ${m.fl} ${what}s` : `Pick a ${what}`}<small class="${S.fl.length === m.fl ? "" : "bad"}">${S.fl.length} of ${m.fl}</small></h4>${groups.length > 1 || (groups.length && m.flSet) ? groups.map(([l, list]) => `<p class="flg">${l}</p><div class="chips">${list.map(chip).join("")}</div>`).join("") + (rest.length ? `<div class="chips">${rest.map(chip).join("")}</div>` : "") : `<div class="chips">${allowed.map(chip).join("")}</div>`}</div>`;
  }
  if (m.dp) h += `<div class="grp"><h4>${m.dp > 1 ? `Pick ${m.dp} dips` : "Pick a dip"}<small class="${dsum === m.dp ? "" : "bad"}">${dsum} of ${m.dp}</small></h4><div class="dips">${dl.map((d) => `<div class="dip"><span><i style="background:${esc(UT.dipColor[d] || "#eee")}"></i><span data-notr>${esc(d)}</span>${(SET.outDips || []).includes(d) ? " · <small>out</small>" : ""}</span><div class="mini"><button data-dm="${esc(d)}" aria-label="Less ${esc(d)}">−</button><span>${S.dp[d] || 0}</span><button data-dp="${esc(d)}" aria-label="More ${esc(d)}" ${(SET.outDips || []).includes(d) ? "disabled" : ""}>+</button></div></div>`).join("")}</div></div>`;
  h += `<div class="grp"><h4><label for="sNote">Note for the kitchen</label><small>optional</small></h4><textarea id="sNote" maxlength="120" placeholder="Extra crispy, sauce on the side…">${esc(S.note)}</textarea></div>`;
  $("#sBody").innerHTML = h; $("#sQty").textContent = S.qty;
  const ok = (!m.fl || S.fl.length === m.fl) && (!m.dp || dsum === m.dp), b = $("#sAdd");
  b.disabled = !ok;
  b.textContent = ok ? `${S.idx != null ? "Update" : "Add"} · ${peso(m.p * S.qty)}` : m.fl && S.fl.length !== m.fl ? `Pick ${m.fl - S.fl.length} more flavor${m.fl - S.fl.length > 1 ? "s" : ""}` : `Pick ${m.dp - dsum} more dip${m.dp - dsum > 1 ? "s" : ""}`;
}
$("#sBody").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const m = byId[S.id]; S.note = $("#sNote").value;
  if (b.dataset.fl) { const f = b.dataset.fl, i = S.fl.indexOf(f); if (i >= 0) S.fl.splice(i, 1); else { if (S.fl.length >= m.fl) S.fl.shift(); S.fl.push(f); } }
  else if (b.dataset.dp) { const d = b.dataset.dp, sum = Object.values(S.dp).reduce((a, c) => a + c, 0); if (sum >= m.dp) { if (m.dp === 1) S.dp = {}; else return toast(`${m.dp} dips max, remove one first`); } S.dp[d] = (S.dp[d] || 0) + 1; }
  else if (b.dataset.dm) { const d = b.dataset.dm; if (S.dp[d]) { S.dp[d]--; if (!S.dp[d]) delete S.dp[d]; } }
  drawSheet();
});
$("#sMinus").onclick = () => { if (S.qty > 1) { S.qty--; S.note = $("#sNote").value; drawSheet(); } };
$("#sPlus").onclick = () => { if (S.qty < 50) { S.qty++; S.note = $("#sNote").value; drawSheet(); } };
$("#sAdd").onclick = () => { const m = byId[S.id], l = { id: S.id, qty: S.qty, fl: S.fl, dp: S.dp, note: $("#sNote").value.trim() }; if (S.idx != null) { cart[S.idx] = l; save(); } else addLine(l); closeM($("#sheet")); renderMenu(); if (isShown($("#drawer"))) drawCart(); toast(S.idx != null ? "Updated" : `${m.n} added`); };

/* group planner */
let people = 6, per = 5, wRice = true, wDrink = true;
function plan() {
  const need = people * per, opts = ["B1", "B2", "BK"].map((i) => byId[i]).filter((o) => o && !isOut(o.id)), lim = need + 30, best = Array(lim + 1).fill(null); best[0] = { c: 0, l: [] };
  for (let p = 0; p <= lim; p++) { if (!best[p]) continue; for (const o of opts) { const q = Math.min(lim, p + o.pcs), c = best[p].c + o.p + 40; if (!best[q] || c < best[q].c) best[q] = { c, l: [...best[p].l, o.id] }; } }
  let r = null; for (let p = need; p <= lim; p++) if (best[p] && (!r || best[p].c < r.c)) r = { ...best[p], p }; if (!r) return null;
  const cnt = {}; r.l.forEach((i) => (cnt[i] = (cnt[i] || 0) + 1)); const items = Object.entries(cnt).map(([id, q]) => ({ id, q }));
  if (wRice && byId.A5 && !isOut("A5")) items.push({ id: "A5", q: people });
  if (wDrink && byId.D5 && !isOut("D5")) items.push({ id: "D5", q: Math.ceil(people / 4) });
  return { items, pcs: r.l.reduce((s, i) => s + byId[i].pcs, 0), tot: items.reduce((s, x) => s + byId[x.id].p * x.q, 0) };
}
function renderPlan() {
  $("#pN").textContent = people; const Pl = plan(); if (!Pl) { $("#pres").innerHTML = "<p>Bundles are sold out right now.</p>"; return; }
  $("#pres").innerHTML = `<ul>${Pl.items.map((x) => `<li><span data-notr>${x.q}× ${esc(byId[x.id].n)}</span><span class="num">${peso(byId[x.id].p * x.q)}</span></li>`).join("")}</ul><div class="ptot"><strong>${peso(Pl.tot)}</strong><small>${peso(Math.ceil(Pl.tot / people))} each · ${Pl.pcs} pcs</small></div><div class="opts"><label><input type="checkbox" id="wRice" ${wRice ? "checked" : ""}> Rice for everyone</label><label><input type="checkbox" id="wDrink" ${wDrink ? "checked" : ""}> 1.5 L Coke per 4 people</label></div><button class="btn" id="planAdd">Add this to my order</button>`;
  $("#wRice").onchange = (e) => { wRice = e.target.checked; renderPlan(); };
  $("#wDrink").onchange = (e) => { wDrink = e.target.checked; renderPlan(); };
  $("#planAdd").onclick = () => { for (const x of Pl.items) { const m = byId[x.id]; if (m.fl || m.dp) { for (let i = 0; i < x.q; i++) cart.push({ id: x.id, qty: 1, fl: [], dp: {}, note: "" }); } else addLine({ id: x.id, qty: x.q }); } save(); renderMenu(); openCart(); toast("Added. Pick flavors for each box"); };
}
$("#pMinus").onclick = () => { if (people > 1) { people--; renderPlan(); } };
$("#pPlus").onclick = () => { if (people < 60) { people++; renderPlan(); } };
document.querySelectorAll("#appetite .chip").forEach((b) => (b.onclick = () => { per = +b.dataset.a; document.querySelectorAll("#appetite .chip").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderPlan(); }));

/* cart, checkout, tracking */
const HOLD_MIN = 30; /* a pick-up order without a payment reference is cancelled after this many minutes (same as the server) */
/* "Add more to this order": while set, the cart is sent as an add-on to that order instead of a new order */
let ADD = ls.get("add", null);
const OPEN_ST = ["new", "prep", "ready"];
const addBanner = () => (ADD ? `<div class="paybox" style="margin-bottom:12px"><strong>Adding to order #${esc(ADD.no)}</strong><span>Pick the extra items from the menu. They go with your first order, under the same name.</span><button class="linkb" id="addCancel" style="margin-top:6px">Cancel adding</button></div>` : "");
let view = "cart", split = 1, ck = ls.get("ck", { name: "", phone: "", time: "ASAP", pay: "counter", note: "" }), T0 = null, poll = null, busy = false;
function openCart() { view = "cart"; drawCart(); if (!isShown($("#drawer"))) openM($("#drawer")); }
$("#openCart").onclick = openCart; $("#barBtn").onclick = openCart;
$("#dBack").onclick = () => { view = "cart"; drawCart(); };
function opts(l) { const o = []; if (l.fl && l.fl.length) o.push(l.fl.join(", ")); const d = Object.entries(l.dp || {}); if (d.length) o.push("Dips: " + d.map(([k, v]) => (v > 1 ? `${k} ×${v}` : k)).join(", ")); if (l.note) o.push("“" + l.note + "”"); return o; }
/* pick-up date and time: the customer chooses the day (today up to 30 days ahead) and the time within opening hours */
const addDay = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PICK_DAYS = 30;
function timesFor(d) {
  const today = dayKey(Date.now()), s = [], o = SHOP.openMinutes, c = SHOP.closeMinutes;
  if (d === today && UT.isOpen()) s.push("ASAP");
  /* opening hours as ranges within the day; hours that run past midnight (e.g. 4 PM to 2 AM) become two ranges */
  const spans = c > o ? [[o + 15, c - 15]] : [[0, c - 15], [o + 15, 1425]];
  const from = d === today ? mnl() + 20 : 0;
  for (const [a, b] of spans) for (let t = Math.ceil(Math.max(a, from) / 15) * 15; t <= b; t += 15) s.push(fmt(t));
  return s;
}
function fixPick() {
  const today = dayKey(Date.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ck.date || "") || ck.date < today) ck.date = today;
  if (ck.date > addDay(today, PICK_DAYS)) ck.date = addDay(today, PICK_DAYS);
  if (ck.date === today && !timesFor(today).length) ck.date = addDay(today, 1); /* closed for the rest of today */
  const ts = timesFor(ck.date); if (!ts.includes(ck.time)) ck.time = ts[0] || "";
}
const dayLabel = (d) => { const today = dayKey(Date.now()); return d === today ? "Today" : d === addDay(today, 1) ? "Tomorrow" : new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }); };
const pickWhen = () => `Pick up ${ck.date && ck.date !== dayKey(Date.now()) ? dayLabel(ck.date) + ", " : ""}${ck.time}`;
function drawCart() {
  const B = $("#dBody"), F = $("#dFoot"); $("#dBack").hidden = view !== "checkout";
  if (B.dataset.v !== view) { B.scrollTop = 0; B.dataset.v = view; }
  if (ADD && (!T0 || T0.id !== ADD.id)) { ADD = null; ls.set("add", null); }
  const wireAddCancel = () => { const c = $("#addCancel"); if (c) c.onclick = () => { ADD = null; ls.set("add", null); view = T0 && T0.id ? "track" : "cart"; drawCart(); }; };
  if (view === "cart") {
    $("#dTitle").textContent = ADD ? `Add to order #${ADD.no}` : "Your order";
    if (!cart.length) { B.innerHTML = addBanner() + `<div class="empty"><h3>Your box is empty</h3><p>Pick something from the menu.</p></div>`; F.innerHTML = `<button class="btn" data-close>Browse the menu</button>`; wireAddCancel(); return; }
    const has = (c) => cart.some((l) => byId[l.id].c === c), ups = [];
    if (!has("drinks")) ups.push("D1", count() > 3 ? "D5" : "D3"); if (!cart.some((l) => l.id === "A3")) ups.push("A3"); if (cart.some((l) => /^[RC]/.test(l.id)) && !cart.some((l) => l.id === "A5")) ups.push("A5");
    const U = ups.filter((id) => byId[id] && !isOut(id)).slice(0, 3);
    B.innerHTML = cart.map((l, i) => { const m = byId[l.id], nd = needs(l), cust = m.fl || m.dp, out = isOut(l.id); return `<div class="line"><div class="th">${P(m)}</div><div><h5 data-notr>${esc(m.n)}</h5><p class="o">${out ? '<strong style="color:var(--red)">Sold out, please remove</strong>' : opts(l).map(esc).join(" · ") || esc(desc(m))}</p>${nd ? `<button class="linkb" data-edit="${i}">Pick flavors and dips</button>` : cust ? `<button class="linkb" data-edit="${i}">Edit</button>` : ""}</div><div class="r"><span class="num" style="font-weight:800">${peso(lineTotal(l))}</span><div class="mini"><button data-lm="${i}" aria-label="Less">−</button><span>${l.qty}</span><button data-lp="${i}" aria-label="More">+</button></div></div></div>`; }).join("")
      + (U.length ? `<div class="ups"><h4>Complete the meal</h4><div class="chips">${U.map((id) => `<button class="chip" data-up="${id}" data-notr>+ ${esc(byId[id].n)} · ${peso(byId[id].p)}</button>`).join("")}</div></div>` : "")
      + `<div class="split"><span>Splitting the bill?</span><div class="mini"><button data-sm aria-label="Fewer people">−</button><span>${split}</span><button data-sp aria-label="More people">+</button></div><strong class="num">${split > 1 ? peso(Math.ceil(total() / split)) + " each" : "Just me"}</strong></div>`;
    const bad = cart.some(needs) || cart.some((l) => isOut(l.id)), closed = SET.accepting === false;
    if (ADD) { B.insertAdjacentHTML("afterbegin", addBanner()); wireAddCancel(); }
    F.innerHTML = `<div class="tot"><span>Total</span><span class="num">${peso(total())}</span></div><button class="btn" id="toCk" ${bad || closed ? "disabled" : ""}>${closed ? "Online ordering is paused. Order at the counter" : bad ? "Finish your choices first" : ADD ? "Continue" : "Checkout"}</button>`;
    $("#toCk").onclick = () => { view = "checkout"; drawCart(); };
    return;
  }
  if (view === "checkout" && ADD) {
    /* add-on checkout: name, phone, table and pick-up time come from the first order; only payment and a note */
    $("#dTitle").textContent = `Add to order #${ADD.no}`;
    const PAYOPTS = [["counter", "Pay at the counter", "Cash, card or QR"], ["gcash", "GCash", "Pay now with your phone"], ["maya", "Maya", "Pay now with your phone"]].filter(([k]) => (k === "counter" ? ADD.mode === "dine" : !!(SHOP.pay[k] || {}).number));
    if (!PAYOPTS.some(([k]) => k === ck.pay)) ck.pay = (PAYOPTS[0] || ["counter"])[0];
    B.innerHTML = `<div class="paybox" style="margin-bottom:14px"><strong>Adding to order #${esc(ADD.no)}</strong><span>${esc(ADD.name)} · ${esc(ADD.when)}</span></div>
    <div class="f"><label>How will you pay for the extra items?</label><div class="pays">${PAYOPTS.map(([k, t, s]) => `<label class="pay" style="${k === "counter" ? "grid-column:1/-1" : ""}"><input type="radio" name="pay" value="${k}" ${ck.pay === k ? "checked" : ""}><span>${t}<br><small style="color:var(--mute);font-weight:600">${s}</small></span></label>`).join("")}</div>${ADD.mode !== "dine" ? `<small class="hint" style="display:block;margin-top:6px">Pick-up orders are paid with GCash or Maya first. We start cooking once your payment is confirmed.</small>` : ""}</div>
    <div class="f"><label for="cNote">Note for the kitchen</label><textarea id="cNote" maxlength="200" placeholder="Anything about the extra items…">${esc(ck.note)}</textarea></div>`;
    B.querySelectorAll("input[name=pay]").forEach((r) => (r.onchange = () => { ck.pay = r.value; }));
    F.innerHTML = `<div class="tot"><span>Extra to pay</span><span class="num">${peso(total())}</span></div><button class="btn" id="place">Add to order #${esc(ADD.no)} · ${peso(total())}</button>`;
    $("#place").onclick = placeAddon;
    return;
  }
  if (view === "checkout") {
    $("#dTitle").textContent = "Checkout"; const isDi = mode === "dine"; fixPick(); const S2 = timesFor(ck.date), TODAY = dayKey(Date.now());
    /* pick-up: GCash or Maya only, paid before the kitchen starts. Dine-in can still pay at the counter. */
    const PAYOPTS = [["counter", "Pay at the counter", "Cash, card or QR"], ["gcash", "GCash", "Pay now with your phone"], ["maya", "Maya", "Pay now with your phone"]].filter(([k]) => (k === "counter" ? isDi : !!(SHOP.pay[k] || {}).number));
    if (!PAYOPTS.some(([k]) => k === ck.pay)) ck.pay = (PAYOPTS[0] || ["counter"])[0];
    B.innerHTML = `<div class="modes" style="background:var(--surf);margin-bottom:16px" role="group" aria-label="Order type">${[["dine", "Dine-in"], ["takeout", "Take-out"]].map(([k, t]) => `<button data-cm="${k}" aria-pressed="${mode === k}" style="color:var(--ink)">${t}</button>`).join("")}</div>
    ${isDi && SET.tables ? `<div class="f tablef" id="f-table"><label for="cTable">What's your table number?</label><input id="cTable" type="text" inputmode="numeric" maxlength="6" placeholder="e.g. 5" autocomplete="off" value="${esc(table)}"><small class="hint">It's on the sign on your table.</small><span class="err">Please type your table number so we can bring your food.</span></div>` : "" /* shown only when Table numbers is on in the kitchen Settings */}
    <div class="f" id="f-name"><label for="cName">Name for the order</label><input id="cName" type="text" maxlength="40" autocomplete="given-name" placeholder="So we can call you" value="${esc(ck.name)}"><span class="err">Type your name (at least 2 letters) so we can call you when your order is ready</span></div>
    ${!isDi ? `<div class="f" id="f-when"><label for="cDate">Pick-up date</label><input id="cDate" type="date" min="${TODAY}" max="${addDay(TODAY, PICK_DAYS)}" value="${ck.date}">
      <label for="cTime" style="margin-top:10px">Pick-up time</label><select id="cTime" ${S2.length ? "" : "disabled"}>${S2.map((t) => `<option ${t === ck.time ? "selected" : ""}>${t}</option>`).join("")}</select><small class="hint" id="cWhen">${esc(dayLabel(ck.date))} at ${esc(ck.time)}</small><span class="err">Pick a day and time when we're open</span></div>` : ""}
    <div class="f" id="f-phone"><label for="cPhone">Mobile number <small style="color:var(--mute);font-weight:600">${SET.rewards.on ? `optional · earn a stamp on orders of ${peso(SET.rewards.minSpend)}+` : "optional"}</small></label><input id="cPhone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="09XX XXX XXXX" value="${esc(ck.phone)}"><span class="err">Use an 11-digit PH number like 0917 123 4567</span><div id="rewardBox"></div></div>
    <div class="f"><label>How will you pay?</label><div class="pays">${PAYOPTS.map(([k, t, s]) => `<label class="pay" style="${k === "counter" ? "grid-column:1/-1" : ""}"><input type="radio" name="pay" value="${k}" ${ck.pay === k ? "checked" : ""}><span>${t}<br><small style="color:var(--mute);font-weight:600">${s}</small></span></label>`).join("")}</div>${!isDi ? `<small class="hint" style="display:block;margin-top:6px">Pick-up orders are paid with GCash or Maya first. We start cooking once your payment is confirmed.</small>` : ""}</div>
    <div class="f"><label for="cNote">Note for the kitchen</label><textarea id="cNote" maxlength="200" placeholder="Allergies, extra crispy, separate bags…">${esc(ck.note)}</textarea></div>`;
    B.querySelectorAll("input[name=pay]").forEach((r) => (r.onchange = () => { ck.pay = r.value; }));
    const cD = $("#cDate"), cT = $("#cTime");
    if (cD) {
      const hint = () => { $("#cWhen").textContent = ck.time ? `${dayLabel(ck.date)} at ${ck.time}` : "We're closed for the rest of that day. Please pick another day."; };
      cD.onchange = () => {
        const today = dayKey(Date.now()); let d = cD.value || today; if (d < today) d = today; if (d > addDay(today, PICK_DAYS)) d = addDay(today, PICK_DAYS);
        ck.date = d; cD.value = d; const ts = timesFor(d); if (!ts.includes(ck.time)) ck.time = ts[0] || "";
        cT.innerHTML = ts.map((t) => `<option ${t === ck.time ? "selected" : ""}>${t}</option>`).join(""); cT.disabled = !ts.length; hint();
      };
      cT.onchange = () => { ck.time = cT.value; hint(); };
    }
    let pt; $("#cPhone").oninput = () => { clearTimeout(pt); pt = setTimeout(checkReward, 500); }; checkReward();
    B.querySelectorAll("[data-cm]").forEach((b) => (b.onclick = () => { grab(); setMode(b.dataset.cm); drawCart(); }));
    drawCkFoot();
    return;
  }
  if (view === "track") {
    $("#dTitle").textContent = "Your order"; const t = T0; if (!t) { view = "cart"; return drawCart(); }
    const L = t.live || t, st = L.status || "new", idx = STATUS.findIndex((s) => s[0] === st), dine = t.mode === "dine";
    const waitPay = !!(t.id && L.hold && st === "new");
    const msg = waitPay ? (L.payRef ? ["Checking your payment", "Your order goes to the kitchen as soon as we confirm your payment."] : ["Waiting for your payment", `We start cooking once your payment is confirmed. Please pay within ${HOLD_MIN} minutes.`])
      : st === "cancelled" && L.expired ? ["Order cancelled", "We didn't receive a payment reference in time. If you already paid, please show your receipt at the counter."]
      : { new: ["Order received", "The kitchen has your order."], prep: ["Frying now", "Your chicken is in the fryer."], ready: [dine && t.table ? "Coming to your table" : "Ready at the counter", dine && t.table ? "Hot and on its way to you." : `Show order ${t.no} at the counter.`], done: ["Enjoy!", "Salamat for eating at Uncle Tenders."], cancelled: ["Order cancelled", "Please ask our staff at the counter."] }[st] || ["Order received", ""];
    const PY = SHOP.pay[t.pay] || { label: "", number: "", name: "" };
    const payBox = !t.id || (st === "cancelled" && !L.paid) ? "" : L.paid ? `<div class="paybox ok"><strong>Paid</strong><span>Thank you! Payment confirmed.</span></div>`
      : t.pay === "counter" ? `<div class="paybox"><strong>Pay at the counter</strong><span>${esc(`Tell the cashier order #${t.no}${dine && t.table ? ` (table ${t.table})` : ""} and pay ${peso(t.total)}. Cash, card or QR (GCash, Maya, bank app).`)}</span></div>`
      : L.payRef ? `<div class="paybox wait"><strong>Payment sent</strong><span>${esc(PY.label)} reference ${esc(L.payRef)}. We'll confirm it shortly.</span></div>`
      : `<div class="paybox"><strong>Pay ${peso(t.total)} with ${esc(PY.label)}</strong><span>${esc(`Send to ${PY.number} · ${PY.name}`)}</span><button class="chip" id="cpAcct" style="margin-top:8px">Copy number</button><div class="f" id="f-ref" style="margin:12px 0 0"><label for="payRef">Reference number from your ${esc(PY.label)} receipt</label><input id="payRef" type="text" inputmode="numeric" maxlength="40" autocomplete="off" placeholder="e.g. 1012 345 678901"><span class="err">Add the reference number so we can match your payment</span></div><button class="btn" id="sendRef" style="margin-top:8px;width:100%">I've paid · send reference</button></div>`;
    B.innerHTML = (t.id ? `<div class="track">${STATUS.map(([k, l], i) => `<div class="${st !== "cancelled" && !waitPay && i <= idx ? "on" : ""} ${i === idx && st !== "done" && !waitPay ? "now" : ""}">${l}</div>`).join("")}</div><div class="statusbig">${msg[0]}</div><p class="statussub">${msg[1]}</p>${payBox}` : `<div class="paybox"><strong>We couldn't reach the kitchen</strong><span>Your order was not sent. Please show this to our staff at the counter, or try again.</span></div>`)
      + (t.id && L.stamped ? `<p class="statussub" style="margin:12px 0 0">You earned a stamp on your card.</p>` : t.id && SET.rewards.on && normPhone(t.phone) && (t.subtotal ?? t.total) >= SET.rewards.minSpend && st !== "cancelled" ? `<p class="statussub" style="margin:12px 0 0">You'll get a stamp once the kitchen starts your order.</p>` : "")
      + (t.id && st === "done" && !L.rated ? `<div class="rate"><strong>How was your food?</strong><div class="stars" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" aria-label="${n} star${n > 1 ? "s" : ""}">★</button>`).join("")}</div><textarea id="rateC" maxlength="300" placeholder="Anything we should know? (optional)"></textarea><button class="btn" id="rateSend" style="margin-top:8px;width:100%" disabled>Send rating</button></div>` : t.id && L.rated ? `<p class="statussub" style="margin-top:12px">Thanks for rating us!</p>` : "")
      + `<div class="ticket" style="margin-top:14px"><h3>Uncle Tenders</h3><div class="tn">Order #${esc(t.no)}</div><div class="tl"><span>${esc(t.modeL)}</span><span>${esc(t.when)}</span></div><div class="tl"><span>${esc(t.name)}</span><span class="num">${esc(t.phone)}</span></div><hr>${t.lines.map((l) => `<div class="tl"><span data-notr>${l.qty}× ${esc(l.n)}</span><span class="num">${peso(l.t)}</span></div>${l.o.length ? `<p class="ts" data-notr>${l.o.map(esc).join("<br>")}</p>` : ""}`).join("")}<hr>${t.discount ? `<div class="tl"><span>Stamp card reward</span><span class="num">−${peso(t.discount)}</span></div>` : ""}<div class="tl big"><span>Total</span><span class="num">${peso(t.total)}</span></div><div class="tl"><span>Payment</span><span>${esc(t.payL)}${L.paid ? " · paid" : ""}</span></div>${t.note ? `<p class="ts" style="margin:6px 0 0">Note: ${esc(t.note)}</p>` : ""}</div>`;
    /* add-ons: each one with its own status and payment */
    const addHtml = (L.addons || []).map((a) => {
      const PA = SHOP.pay[a.pay] || { label: "", number: "", name: "" };
      const stTxt = a.status === "cancelled" ? (a.expired ? "Cancelled · not paid in time" : "Cancelled") : a.hold ? (a.payRef ? "Checking your payment" : "Waiting for your payment") : ({ new: "Received", prep: "Preparing", ready: "Ready", done: "Completed" }[a.status] || "");
      const pay = a.status === "cancelled" ? "" : a.paid ? `<span style="color:var(--ok);font-weight:800">Paid ✓</span>`
        : a.pay === "counter" ? `<span>${esc(`Pay ${peso(a.total)} at the counter`)}</span>`
        : a.payRef ? `<span>${esc(`${PA.label} reference ${a.payRef}. We'll confirm it shortly.`)}</span>`
        : `<span>${esc(`Send ${peso(a.total)} to ${PA.label} ${PA.number} · ${PA.name}`)}</span><div class="f" data-aref="${esc(a.id)}" style="margin:10px 0 0"><label>Reference number from your ${esc(PA.label)} receipt</label><input type="text" inputmode="numeric" maxlength="40" autocomplete="off" placeholder="e.g. 1012 345 678901"><span class="err">Add the reference number so we can match your payment</span></div><button class="btn" data-asend="${esc(a.id)}" style="margin-top:8px;width:100%">I've paid · send reference</button>`;
      return `<div class="paybox" style="margin-top:12px"><strong>Add-on #${esc(a.no)} · ${peso(a.total)} · ${esc(stTxt)}</strong><span data-notr>${(a.lines || []).map((l) => `${esc(l.qty)}× ${esc(l.n)}`).join("<br>")}</span>${pay}</div>`;
    }).join("");
    if (addHtml) B.insertAdjacentHTML("beforeend", addHtml);
    const canAdd = !!(t.id && OPEN_ST.includes(st) && !L.expired);
    F.innerHTML = t.id ? `${canAdd ? `<button class="btn" id="addTo">Add more to this order</button>` : ""}<button class="btn ghost" id="addMore">${canAdd ? "Back to menu" : "Order something else"}</button>` : `<button class="btn" id="retry">Try sending again</button><button class="btn ghost" id="addMore">Back to menu</button>`;
    const at = $("#addTo"); if (at) at.onclick = () => { ADD = { id: t.id, no: t.no, mode: t.mode, name: t.name, when: t.when }; ls.set("add", ADD); view = "cart"; closeM($("#drawer")); toast(`Pick the extra items, then open your order to add them to #${t.no}`); };
    B.querySelectorAll("[data-asend]").forEach((btn) => (btn.onclick = async () => {
      const id = btn.dataset.asend, f = B.querySelector(`[data-aref="${CSS.escape(id)}"]`), v = f.querySelector("input").value.trim();
      f.classList.toggle("bad", v.length < 4); if (v.length < 4) return;
      btn.disabled = true;
      try { await api(`orders/${id}/payref`, { method: "POST", body: { ref: v } }); toast("Reference sent"); if (startPoll.tick) await startPoll.tick(); drawCart(); }
      catch (e) { btn.disabled = false; toast(e.code === "ref_used" ? "That reference number was already used. Please check your receipt." : "Could not send. Show your receipt at the counter"); }
    }));
    const cp = $("#cpAcct"); if (cp) cp.onclick = () => copy(PY.number.replace(/\s/g, ""), "Number copied");
    const sr = $("#sendRef"); if (sr) sr.onclick = async () => { const v = $("#payRef").value.trim(); $("#f-ref").classList.toggle("bad", v.length < 4); if (v.length < 4) return; sr.disabled = true; try { const r = await api(`orders/${t.id}/payref`, { method: "POST", body: { ref: v } }); T0.live = r; ls.set("track", T0); drawCart(); toast("Reference sent"); } catch (e) { sr.disabled = false; toast(e.code === "ref_used" ? "That reference number was already used. Please check your receipt." : "Could not send. Show your receipt at the counter"); } };
    const rt = $("#retry"); if (rt) rt.onclick = () => { cart = t.cart || []; save(); T0 = null; view = "checkout"; drawCart(); };
    $("#addMore").onclick = () => { view = "cart"; closeM($("#drawer")); };
    let stars = 0; const sb = $("#stars");
    if (sb) { sb.onclick = (e) => { const b = e.target.closest("[data-star]"); if (!b) return; stars = +b.dataset.star; sb.querySelectorAll("button").forEach((x) => x.classList.toggle("on", +x.dataset.star <= stars)); $("#rateSend").disabled = false; };
      $("#rateSend").onclick = async () => { $("#rateSend").disabled = true; try { T0.live = await api(`orders/${t.id}/feedback`, { method: "POST", body: { stars, comment: $("#rateC").value } }); ls.set("track", T0); drawCart(); toast("Salamat for the rating!"); } catch (e) { $("#rateSend").disabled = false; toast("Could not send. Try again"); } }; }
  }
}
async function placeAddon() {
  if (busy || !ADD) return; grab(); busy = true;
  const btn = $("#place"); btn.disabled = true; btn.textContent = "Sending…";
  try {
    const a = await api(`orders/${ADD.id}/addon`, { method: "POST", body: { pay: ck.pay, note: ck.note, lines: cart.map((l) => ({ id: l.id, qty: l.qty, fl: l.fl || [], dp: l.dp || {}, note: l.note || "" })) } });
    const no = ADD.no; ADD = null; ls.set("add", null); cart = []; save(); renderMenu();
    if (T0) { const lv = T0.live || {}; T0.live = { ...lv, addons: [...(lv.addons || []), { ...a, lines: a.lines }] }; ls.set("track", T0); }
    view = "track"; drawCart(); startPoll();
    toast(a.hold ? `Added as #${a.no}. Pay now so we can start cooking it` : `Added to order #${no} as #${a.no}`);
  } catch (e) {
    const why = { not_open: "That order is already finished. Please place a new order.", closed: "Online ordering is paused. Please order at the counter.", sold_out: "Something you picked just sold out. Please check.", pay_online: "Pick-up orders are paid with GCash or Maya.", pay_setup: "Online payment isn't available right now. Please order at the counter." }[e.code];
    toast(why || "Could not add. Please try again");
    if (e.code === "not_open") { ADD = null; ls.set("add", null); }
    if (e.code === "sold_out" || e.code === "closed") await refreshState();
    view = "cart"; drawCart();
  } finally { busy = false; }
}
function payable() { return Math.max(0, total() - (useReward && CARD && CARD.available > 0 ? Math.min(SET.rewards.value, total()) : 0)); }
function drawCkFoot() {
  const F = $("#dFoot"), d = total() - payable();
  F.innerHTML = `${d ? `<div class="tl" style="color:var(--ok);font-weight:700"><span>Stamp card reward</span><span class="num">−${peso(d)}</span></div>` : ""}<div class="tot"><span>Total</span><span class="num">${peso(payable())}</span></div><button class="btn" id="place">Place order · ${peso(payable())}</button>`;
  $("#place").onclick = place;
}
async function checkReward() {
  const el = $("#cPhone"), box = $("#rewardBox"); if (!el || !box) return;
  const p = normPhone(el.value);
  if (!p || !SET.rewards.on) { CARD = null; useReward = false; box.innerHTML = ""; drawCkFoot(); return; }
  try { const c = await api(`card?phone=${p}`); if (normPhone($("#cPhone") && $("#cPhone").value) !== p) return; CARD = { phone: p, ...c }; } catch (e) { CARD = null; }
  if (CARD && CARD.available > 0) box.innerHTML = `<label class="reward"><input type="checkbox" id="useRw" ${useReward ? "checked" : ""}><span>You have ${CARD.available} reward${CARD.available > 1 ? "s" : ""}! Use one for ${peso(SET.rewards.value)} off this order.</span></label>`;
  else if (CARD) box.innerHTML = `<p class="backend" style="margin:6px 0 0;color:var(--mute)">${CARD.stamps} of ${SET.rewards.needed} stamps so far.</p>`;
  else box.innerHTML = "";
  const u = $("#useRw"); if (u) u.onchange = () => { useReward = u.checked; drawCkFoot(); };
  if (!CARD || !CARD.available) useReward = false;
  drawCkFoot();
}
function copy(txt, msg) { try { navigator.clipboard.writeText(txt).then(() => toast(msg), () => toast("Could not copy. Long-press to copy instead")); } catch (e) { toast("Could not copy. Long-press to copy instead"); } }
function grab() { const v = (id) => { const e = $(id); return e ? e.value.trim() : undefined; }; for (const [k, id] of [["name", "#cName"], ["phone", "#cPhone"], ["date", "#cDate"], ["time", "#cTime"], ["note", "#cNote"]]) { const x = v(id); if (x !== undefined) ck[k] = x; } const tb = v("#cTable"); if (tb !== undefined) table = tb; ls.set("ck", { ...ck, note: "" }); }
async function place() {
  if (busy) return; grab(); let ok = true;
  const chk = (id, c) => { const f = $(id); if (!f) return; f.classList.toggle("bad", !c); if (!c && ok) { ok = false; f.querySelector("input,textarea").focus(); } };
  chk("#f-table", !SET.tables || mode !== "dine" || /^[\w-]{1,6}$/.test(table));
  chk("#f-name", /\p{L}[^\p{L}]*\p{L}/u.test(ck.name)); if (mode !== "dine") chk("#f-when", !!ck.time && timesFor(ck.date).includes(ck.time)); chk("#f-phone", !ck.phone || /^(\+?63|0)9\d{9}$/.test(ck.phone.replace(/[\s-]/g, "")));
  if (!ok) return;
  busy = true; const btn = $("#place"); btn.disabled = true; btn.textContent = "Sending to the kitchen…";
  const body = { mode, table: mode === "dine" ? table : "", name: ck.name, phone: ck.phone, time: ck.time, date: mode === "dine" ? "" : ck.date, pay: ck.pay, note: ck.note, useReward: !!(useReward && CARD && CARD.available > 0), lines: cart.map((l) => ({ id: l.id, qty: l.qty, fl: l.fl || [], dp: l.dp || {}, note: l.note || "" })) };
  try {
    const o = await api("orders", { method: "POST", body });
    useReward = false; CARD = null;
    T0 = { ...o, live: o }; ls.set("track", T0); ls.set("last", cart); cart = []; save(); renderMenu(); $("#again").hidden = false;
    startPoll(); view = "track"; drawCart(); toast(o.hold ? "Order saved. Pay now so we can start cooking" : "Order sent to the kitchen");
  } catch (e) {
    const why = { no_reward: "That reward isn't available anymore.", closed: "Online ordering is paused. Please order at the counter.", sold_out: "Something in your order just sold out. Please check your order.", table: "Please add your table number.", name: "Please type your name (at least 2 letters) so we can call you.", phone: "Please check your mobile number.", date: "Please pick a pick-up day within the next 30 days.", pay_online: "Pick-up orders are paid with GCash or Maya.", pay_setup: "Online payment isn't available right now. Please order at the counter." }[e.code];
    if (why) { toast(why); if (e.code === "closed" || e.code === "sold_out") await refreshState(); view = e.code === "pay_online" ? "checkout" : "cart"; drawCart(); }
    else { T0 = { id: null, no: "—", mode, modeL: mode === "dine" ? "Dine-in" : "Take-out", table, when: mode === "dine" ? (table ? `Table ${table}` : "Dine-in") : pickWhen(), name: ck.name, phone: ck.phone, pay: ck.pay, payL: ck.pay === "counter" ? "Pay at counter" : SHOP.pay[ck.pay].label, note: ck.note, total: total(), lines: cart.map((l) => ({ qty: l.qty, n: byId[l.id].n, t: lineTotal(l), o: opts(l) })), cart: [...cart] }; view = "track"; drawCart(); }
  } finally { busy = false; }
}
/* order tracking: live through Ably when the shop has it set up (instant), otherwise a check every 5 s.
   Nothing is checked while the page is hidden, and it stops once the order is served or cancelled. */
let ES = null, esFor = "", esWait = 3000;
function stopLive() { try { if (ES) ES.close(); } catch (e) {} ES = null; esFor = ""; }
async function startLive(id) {
  if (typeof EventSource === "undefined" || esFor === id) return;
  stopLive(); esFor = id;
  let rt = null; try { rt = await api(`orders/${id}/rt`); } catch (e) {}
  if (!rt || rt.mode !== "ably" || esFor !== id) { if (esFor === id) esFor = ""; return; }
  const es = new EventSource(`${rt.url}?v=1.2&channels=${encodeURIComponent(rt.channel)}&accessToken=${encodeURIComponent(rt.token)}`); ES = es;
  es.onopen = () => { esWait = 3000; startPoll.slow = true; };
  es.onmessage = () => startPoll.tick && startPoll.tick();
  es.onerror = () => { if (ES !== es) return; startPoll.slow = false; stopLive(); setTimeout(() => { if (T0 && T0.id === id && !document.hidden) startLive(id); }, esWait); esWait = Math.min(esWait * 2, 60000); };
}
function startPoll() {
  clearTimeout(poll); if (!T0 || !T0.id) return; $("#myOrder").hidden = false;
  const id = T0.id;
  const tick = startPoll.tick = async () => {
    if (!T0 || T0.id !== id) return;
    try { const r = await api(`orders/${T0.id}`); const prev = T0.live && T0.live.status, prevPaid = T0.live && T0.live.paid, prevHold = T0.live && T0.live.hold, prevAdd = T0.live && T0.live.addons; T0.live = r; ls.set("track", T0);
      if (prev && prev !== r.status) toast("Order update: " + ((STATUS.find((s) => s[0] === r.status) || [0, "Cancelled"])[1]));
      else if (!prevPaid && r.paid) toast(prevHold ? "Payment confirmed. Your order is in the kitchen" : "Payment confirmed");
      for (const a of r.addons || []) { const pa = ((prevAdd || []).find((x) => x.id === a.id)) || {}; if (pa.status && pa.status !== a.status) toast(`Add-on #${a.no}: ` + ((STATUS.find((s) => s[0] === a.status) || [0, "Cancelled"])[1])); else if (pa.id && !pa.paid && a.paid) toast(`Add-on #${a.no} payment confirmed`); }
      if (isShown($("#drawer")) && view === "track") drawCart();
      if ((r.status === "done" || r.status === "cancelled") && !(r.addons || []).some((a) => OPEN_ST.includes(a.status))) { clearTimeout(poll); stopLive(); return false; }
    } catch (e) { if (e.status === 404) { clearTimeout(poll); stopLive(); return false; } }
  };
  const loop = async () => { if (document.hidden) return; if ((await tick()) === false) return; poll = setTimeout(loop, startPoll.slow ? 60000 : 5000); };
  loop(); startLive(id);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { clearTimeout(poll); stopLive(); startPoll.slow = false; } });
$("#myOrder").onclick = () => { view = "track"; drawCart(); openM($("#drawer")); };
$("#dBody").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.edit != null) openSheet(cart[+b.dataset.edit].id, +b.dataset.edit);
  else if (b.dataset.lp != null) { const l = cart[+b.dataset.lp]; if (l.qty < 50) l.qty++; save(); drawCart(); renderMenu(); }
  else if (b.dataset.lm != null) { const i = +b.dataset.lm; cart[i].qty--; if (!cart[i].qty) cart.splice(i, 1); save(); drawCart(); renderMenu(); }
  else if (b.dataset.up) { const m = byId[b.dataset.up]; if (m.dp) openSheet(m.id); else { addLine({ id: m.id, qty: 1 }); drawCart(); renderMenu(); } }
  else if ("sp" in b.dataset) { split = Math.min(30, split + 1); drawCart(); } else if ("sm" in b.dataset) { split = Math.max(1, split - 1); drawCart(); }
});
document.addEventListener("click", (e) => { const c = e.target.closest("[data-close]"); if (c) closeM(c.closest(".modal")); });
document.querySelectorAll(".modal").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) closeM(d); }));
$("#drawer").addEventListener("close", () => { if (view === "checkout") grab(); });
$("#again").onclick = () => { const l = ls.get("last", []); if (!l.length) return; l.forEach((x) => byId[x.id] && addLine({ ...x })); renderMenu(); openCart(); };
$("#again").hidden = !ls.get("last", []).length;
document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshState(); if (T0 && T0.id) startPoll(); } });

/* language */
$("#langBtn").querySelector(".lfull").textContent = TL ? "English" : "Tagalog"; $("#langBtn").querySelector(".lshort").textContent = TL ? "EN" : "TL";
$("#langBtn").onclick = () => window.setLang(TL ? "en" : "tl");

/* stamp card */
$("#myCard").onclick = () => { drawCardM(); openM($("#cardM")); };
function drawCardM(c) {
  const rw = SET.rewards, B = $("#cardBody");
  if (!c) { B.innerHTML = `<p style="margin-top:0">${esc(`Get a stamp for every order of ${peso(rw.minSpend)} or more. Collect ${rw.needed} stamps and get ${peso(rw.value)} off your next order.`)}</p><div class="f" id="f-cp"><label for="cardPhone">Your mobile number</label><input id="cardPhone" type="tel" inputmode="tel" placeholder="09XX XXX XXXX" value="${esc(ck.phone)}"><span class="err">Use an 11-digit PH number like 0917 123 4567</span></div><button class="btn" id="cardGo" style="width:100%">Show my stamps</button>`;
    const go = async () => { const p = normPhone($("#cardPhone").value); $("#f-cp").classList.toggle("bad", !p); if (!p) return; try { const r = await api(`card?phone=${p}`); ck.phone = p; ls.set("ck", { ...ck, note: "" }); drawCardM({ ...r, phone: p }); } catch (e) { toast("Could not load your card"); } };
    $("#cardGo").onclick = go; $("#cardPhone").onkeydown = (e) => { if (e.key === "Enter") go(); }; return; }
  const chick = '<svg viewBox="-20 -12 40 24" aria-hidden="true"><use href="#td"/></svg>';
  B.innerHTML = `<div class="cardbox"><h3>Uncle Tenders</h3><div style="opacity:.85">Stamp card · ${esc(c.phone.slice(0, 4))}•••${esc(c.phone.slice(-3))}</div><div class="stampgrid">${Array.from({ length: rw.needed }, (_, i) => `<div class="stamp ${i < c.stamps ? "on" : ""}">${i < c.stamps ? chick : i + 1}</div>`).join("")}</div><div style="font-weight:800">${c.stamps} of ${rw.needed} stamps</div></div>
  ${c.available ? `<div class="reward" style="margin-top:14px"><span>${esc(`You have ${c.available} reward${c.available > 1 ? "s" : ""} worth ${peso(rw.value)} off each. Use it at checkout with this number.`)}</span></div>` : `<p style="color:var(--mute)">${rw.needed - c.stamps} more stamp${rw.needed - c.stamps === 1 ? "" : "s"} to get ${peso(rw.value)} off.</p>`}
  <p class="backend" style="color:var(--mute);font-size:14px">Stamps are added when the kitchen starts an order of ${peso(rw.minSpend)} or more placed with this number.</p><button class="btn ghost" id="cardOther" style="width:100%">Check another number</button>`;
  $("#cardOther").onclick = () => drawCardM();
}
/* call staff */
$("#callM").addEventListener("click", async (e) => { const b = e.target.closest("[data-req]"); if (!b) return; b.disabled = true; try { await api("requests", { method: "POST", body: { table, type: b.dataset.req } }); closeM($("#callM")); toast("Got it! A staff member is coming."); } catch (err) { toast("Could not send. Please wave at our staff"); } b.disabled = false; });

async function refreshState() {
  try { const s = await api("state"); SET = { ...SET, ...s, accepting: s.accepting !== false, soldOut: s.soldOut || {}, autoSoldOut: s.autoSoldOut || {}, outFlavors: s.outFlavors || [], outDips: s.outDips || [], popular: s.popular || { best: [], today: null }, photos: s.photos || {} }; online = true; }
  catch (e) { online = false; }
  $("#closedbar").hidden = SET.accepting !== false;
  $("#promo").hidden = !SET.promo; $("#promo").textContent = SET.promo || "";
  $("#waitTxt").hidden = !SET.wait; $("#waitTxt").textContent = SET.wait ? `Usual wait: about ${SET.wait} min` : "";
  $("#myCard").hidden = !(SET.rewards && SET.rewards.on);
  document.body.classList.toggle("tables-on", !!SET.tables);
  renderMenu(); renderPlan(); renderBadges();
  if (isShown($("#drawer")) && view === "cart") drawCart();
}
addEventListener("hashchange", () => { readHash(); setMode(mode); });

renderStatus(); setMode(mode); renderMenu(); renderPlan(); renderBadges(); setInterval(renderStatus, 60000);
const tr = ls.get("track", null); if (tr && tr.id && tr.at && Date.now() - tr.at < 8 * 3600e3) { T0 = tr; startPoll(); }
refreshState(); setInterval(refreshState, 120000);
})();

/* ---------- hero logo: tilt, tap burst and fun lines ---------- */
(() => {
  const H = document.getElementById("hlogo"), tilt = document.getElementById("tilt"), badge = document.getElementById("heroBadge"), bub = document.getElementById("heroBubble"), tap = document.getElementById("tapMe");
  if (!H || !badge) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const set = (x, y) => { tilt.style.setProperty("--ry", `${x * 16}deg`); tilt.style.setProperty("--rx", `${-y * 14}deg`); };
  H.addEventListener("pointermove", (e) => { if (calm) return; const r = tilt.getBoundingClientRect(); set(Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)), Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1))); });
  H.addEventListener("pointerleave", () => set(0, 0));
  const LINES = { en: ["Uncle knows best!", "Crispy na crispy!", "Sulit every bite!", "Sauce it up!", "Barkada time!", "Hot and fresh!", "First in Ilocos Sur!"], tl: ["Si Uncle ang bahala!", "Crispy na crispy!", "Sulit bawat kagat!", "Sawsaw pa more!", "Barkada time!", "Mainit at bagong luto!", "Una sa Ilocos Sur!"] };
  let li = 0, hideT = 0;
  const TD = '<svg viewBox="-20 -13 40 26"><use href="#td"/></svg>';
  badge.addEventListener("click", () => {
    if (tap) tap.classList.add("gone");
    badge.classList.remove("boing"); void badge.offsetWidth; badge.classList.add("boing");
    try { navigator.vibrate && navigator.vibrate(25); } catch (e) {}
    const L = LINES[window.LANG === "tl" ? "tl" : "en"]; bub.textContent = L[li++ % L.length]; bub.classList.add("show");
    clearTimeout(hideT); hideT = setTimeout(() => bub.classList.remove("show"), 1800);
    if (calm) return;
    for (let i = 0; i < 16; i++) {
      const el = document.createElement("span"), tender = i % 3 === 0;
      el.className = "pop" + (tender ? "" : " star"); if (tender) el.innerHTML = TD;
      const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.4, dist = 120 + Math.random() * 110, size = tender ? 1.4 : 0.5 + Math.random() * 0.7;
      H.appendChild(el);
      el.animate([{ transform: "translate(0,0) scale(.2) rotate(0deg)", opacity: 1 }, { transform: `translate(${Math.cos(a) * dist}px,${Math.sin(a) * dist - 30}px) scale(${size}) rotate(${(Math.random() - 0.5) * 540}deg)`, opacity: 1, offset: 0.7 }, { transform: `translate(${Math.cos(a) * dist * 1.1}px,${Math.sin(a) * dist + 60}px) scale(${size * 0.8}) rotate(${(Math.random() - 0.5) * 720}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 400, easing: "cubic-bezier(.2,.7,.4,1)" }).onfinish = () => el.remove();
    }
  });
})();
