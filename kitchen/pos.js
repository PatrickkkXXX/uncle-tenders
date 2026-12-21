/* Counter order (cashier page): tap items for a walk-in customer, like the counter at Jollibee or McDo.
   Charge = payment window first, then the order goes to the kitchen already paid (receipt + drawer).
   Pay later = the order goes to the kitchen now and is paid from the Orders tab. */
(() => {
const { esc, peso, pic } = UT;
const $ = (s) => document.querySelector(s);
let K = null, CAT = "", Q = "", CART = [], MODE = "dine", busy = false;
const MENU = () => UT.menu, byId = () => UT.byId, SETS = () => (K && K.sets ? K.sets() : {}) || {};
const ls = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; CART = ls.get("ut-pos-cart", []).filter((l) => byId()[l.id]); draw(); });
document.addEventListener("tab-pos", () => { if (K) draw(); });

const isOut = (m) => { const S = SETS(); return !!((S.soldOut || {})[m.id] || (S.autoSoldOut || {})[m.id]); };
const total = () => CART.reduce((a, l) => a + byId()[l.id].p * l.qty, 0);
const save = () => ls.set("ut-pos-cart", CART);
const optsText = (l) => [l.fl && l.fl.length ? l.fl.join(", ") : "", Object.keys(l.dp || {}).length ? "Dips: " + Object.entries(l.dp).map(([d, n]) => (n > 1 ? `${d} ×${n}` : d)).join(", ") : "", l.note ? `“${l.note}”` : ""].filter(Boolean).join(" · ");

function draw() {
  const box = $("#posItems"); if (!box) return;
  const M = MENU(), cats = M.categories.filter(([id]) => M.items.some((i) => i.c === id && !i.hidden));
  if (!CAT || !cats.some(([id]) => id === CAT)) CAT = cats[0] ? cats[0][0] : "";
  $("#posCats").innerHTML = cats.map(([id, n]) => `<button class="chip" data-cat="${esc(id)}" aria-pressed="${!Q && id === CAT}">${esc(n)}</button>`).join("");
  const q = Q.trim().toLowerCase(), photos = SETS().photos || {};
  const list = M.items.filter((i) => !i.hidden && (q ? (i.id + " " + i.n + " " + (i.d || "")).toLowerCase().includes(q) : i.c === CAT));
  box.innerHTML = list.map((m) => { const out = isOut(m), inCart = CART.filter((l) => l.id === m.id).reduce((a, l) => a + l.qty, 0);
    return `<button class="ptile ${out ? "out" : ""}" data-add="${esc(m.id)}" ${out ? "disabled" : ""}><span class="pimg">${pic(m, photos)}</span>${/^[RCB]\d$|^BK$/.test(m.id) ? `<span class="pcode">${esc(m.id)}</span>` : ""}${inCart ? `<span class="pin">${inCart}</span>` : ""}<b>${esc(m.n)}</b><span class="pp">${out ? "Sold out" : peso(m.p)}</span></button>`; }).join("") || '<p class="backend">Nothing matches.</p>';
  drawCart();
}
function drawCart() {
  const el = $("#posCart"); if (!el) return;
  el.innerHTML = CART.length ? CART.map((l, i) => { const m = byId()[l.id], o = optsText(l);
    return `<div class="pline"><div><b>${esc(m.n)}</b>${o ? `<small>${esc(o)}</small>` : ""}${m.fl || m.dp ? `<button class="linkb" data-edit="${i}">Change</button>` : ""}</div><div class="pq"><button data-minus="${i}" aria-label="Less">−</button><span>${l.qty}</span><button data-plus="${i}" aria-label="More">+</button></div><b class="pt">${peso(m.p * l.qty)}</b></div>`; }).join("")
    : '<p class="backend" style="text-align:center;padding:24px 0">Tap items on the left to start an order.</p>';
  const t = total(), n = CART.reduce((a, l) => a + l.qty, 0);
  $("#posTotal").textContent = peso(t); $("#posCount").textContent = n ? `${n} item${n === 1 ? "" : "s"}` : "";
  $("#posCharge").textContent = CART.length ? `Charge ${peso(t)}` : "Charge"; $("#posCharge").disabled = !CART.length || busy; $("#posLater").disabled = !CART.length || busy; $("#posClear").disabled = !CART.length;
  document.querySelectorAll("#posMode [data-pm]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.pm === MODE));
  $("#posTableF").hidden = MODE !== "dine";
}

/* picker for flavors and dips, same rules as the customer menu */
function picker(id, idx) {
  const m = byId()[id], S = SETS(), FG = MENU().flavorGroup || {}, src = idx != null ? CART[idx] : null;
  const st = { fl: src ? [...(src.fl || [])] : [], dp: src ? { ...(src.dp || {}) } : {}, qty: src ? src.qty : 1, note: src ? src.note || "" : "" };
  const allowed = m.flSet ? MENU().flavors.filter((f) => FG[f] === m.flSet) : MENU().flavors, dips = m.dipList || MENU().dips.map((d) => d[0]);
  const render = () => {
    const dsum = Object.values(st.dp).reduce((a, b) => a + b, 0), chip = (f) => { const o = (S.outFlavors || []).includes(f); return `<button class="chip" data-fl="${esc(f)}" aria-pressed="${st.fl.includes(f)}" ${o && !st.fl.includes(f) ? "disabled" : ""}>${esc(f)}${o ? " · out" : ""}</button>`; };
    const groups = [["hf", "House favorites"], ["sf", "Signature"]].map(([k, l]) => [l, allowed.filter((f) => FG[f] === k)]).filter(([, l]) => l.length), rest = allowed.filter((f) => !FG[f]);
    $("#smbox").innerHTML = `<h2>${esc(m.n)} <span style="color:var(--red)">${peso(m.p)}</span></h2>
      ${m.fl ? `<h4 class="ph4">${m.fl > 1 ? `Pick ${m.fl} flavors` : "Pick a flavor"}<small class="${st.fl.length === m.fl ? "okc" : "badc"}">${st.fl.length} of ${m.fl}</small></h4>${groups.map(([l, list]) => `<p class="pflg">${l}</p><div class="chips">${list.map(chip).join("")}</div>`).join("")}${rest.length ? `<div class="chips">${rest.map(chip).join("")}</div>` : ""}` : ""}
      ${m.dp ? `<h4 class="ph4">${m.dp > 1 ? `Pick ${m.dp} dips` : "Pick a dip"}<small class="${dsum === m.dp ? "okc" : "badc"}">${dsum} of ${m.dp}</small></h4><div class="pdips">${dips.map((d) => { const o = (S.outDips || []).includes(d); return `<div class="pdip"><span>${esc(d)}${o ? " · out" : ""}</span><span class="pq"><button data-dm="${esc(d)}">−</button><span>${st.dp[d] || 0}</span><button data-dp="${esc(d)}" ${o ? "disabled" : ""}>+</button></span></div>`; }).join("")}</div>` : ""}
      <div class="f" style="margin-top:12px"><label for="pNote">Note for the kitchen <small class="backend">optional</small></label><input id="pNote" type="text" maxlength="120" value="${esc(st.note)}" placeholder="Extra crispy, sauce on the side…"></div>
      <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span class="pq big"><button data-q="-1">−</button><span>${st.qty}</span><button data-q="1">+</button></span>
      <span style="display:flex;gap:8px"><button class="btn ghost" id="pCancel">Cancel</button><button class="btn" id="pAdd" ${(m.fl && st.fl.length !== m.fl) || (m.dp && dsum !== m.dp) ? "disabled" : ""}>${idx != null ? "Update" : "Add"} · ${peso(m.p * st.qty)}</button></span></div>`;
  };
  render(); $("#smodal").hidden = false;
  $("#smbox").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; st.note = ($("#pNote") || {}).value || st.note;
    const dsum = Object.values(st.dp).reduce((a, c) => a + c, 0);
    if (b.dataset.fl) { const f = b.dataset.fl, i = st.fl.indexOf(f); if (i >= 0) st.fl.splice(i, 1); else { if (st.fl.length >= m.fl) st.fl.shift(); st.fl.push(f); } }
    else if (b.dataset.dp) { if (dsum >= m.dp) { if (m.dp === 1) st.dp = {}; else return K.toast(`${m.dp} dips max`); } st.dp[b.dataset.dp] = (st.dp[b.dataset.dp] || 0) + 1; }
    else if (b.dataset.dm) { const d = b.dataset.dm; if (st.dp[d]) { st.dp[d]--; if (!st.dp[d]) delete st.dp[d]; } }
    else if (b.dataset.q) st.qty = Math.max(1, Math.min(50, st.qty + +b.dataset.q));
    else if (b.id === "pCancel") { $("#smodal").hidden = true; $("#smbox").onclick = null; return; }
    else if (b.id === "pAdd") { const line = { id, qty: st.qty, fl: st.fl, dp: st.dp, note: st.note.trim() }; if (idx != null) CART[idx] = line; else CART.push(line); save(); $("#smodal").hidden = true; $("#smbox").onclick = null; draw(); return; }
    render();
  };
}

document.addEventListener("click", (e) => {
  const v = $("#posView"); if (!v || v.hidden || !e.target.closest("#posView")) return;
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.cat) { CAT = b.dataset.cat; Q = ""; $("#posQ").value = ""; draw(); }
  else if (b.dataset.add) { const m = byId()[b.dataset.add]; if (m.fl || m.dp) return picker(m.id); const same = CART.find((l) => l.id === m.id && !l.note); if (same) same.qty++; else CART.push({ id: m.id, qty: 1, fl: [], dp: {}, note: "" }); save(); draw(); b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
  else if (b.dataset.plus) { CART[+b.dataset.plus].qty++; save(); draw(); }
  else if (b.dataset.minus) { const l = CART[+b.dataset.minus]; if (l.qty > 1) l.qty--; else CART.splice(+b.dataset.minus, 1); save(); draw(); }
  else if (b.dataset.edit) { const l = CART[+b.dataset.edit]; picker(l.id, +b.dataset.edit); }
  else if (b.dataset.pm) { MODE = b.dataset.pm; drawCart(); }
  else if (b.id === "posClear") { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to clear"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "Clear"; }, 3000); return; } CART = []; save(); b.dataset.sure = ""; b.textContent = "Clear"; draw(); }
  else if (b.id === "posCharge") send(true);
  else if (b.id === "posLater") send(false);
});
document.addEventListener("input", (e) => { if (e.target.id === "posQ") { Q = e.target.value; draw(); } });

async function send(charge) {
  if (!CART.length || busy) return;
  /* a name is needed so the counter can call it out when the order is ready */
  const nf = document.getElementById("posNameF"), nm = $("#posName").value.trim();
  const okName = /\p{L}[^\p{L}]*\p{L}/u.test(nm); /* at least 2 letters, not "." or "a" */
  if (nf) nf.classList.toggle("bad", !okName);
  if (!okName) { K.toast("Type the customer's real name (at least 2 letters)"); $("#posName").focus(); return; }
  const t = total();
  let r = null;
  /* payment first: if the cashier cancels, nothing is sent to the kitchen */
  if (charge) { r = window.PRINT ? await window.PRINT.pay({ no: "new", total: t, pay: "counter", payL: "Counter" }) : { paidVia: "cash" }; if (!r) return; }
  busy = true; drawCart();
  const body = { mode: MODE, table: MODE === "dine" ? $("#posTable").value.trim() : "", name: $("#posName").value.trim(), phone: $("#posPhone").value.trim(), pay: "counter", note: $("#posNote").value.trim(), lines: CART.map((l) => ({ id: l.id, qty: l.qty, fl: l.fl || [], dp: l.dp || {}, note: l.note || "" })) };
  try {
    const o = await K.call("admin/orders", { method: "POST", body });
    K.addOrder(o);
    if (window.PRINT && window.PRINT.autoSlipOk()) await window.PRINT.slip(o);
    if (charge) await K.takePayment(o, r); else K.toast(`Order #${o.no} sent to the kitchen. Not paid yet.`);
    CART = []; save(); ["#posName", "#posPhone", "#posNote", "#posTable"].forEach((s) => ($(s).value = ""));
    $("#posDone").innerHTML = `<b>#${esc(o.no)}</b> ${charge ? "paid and sent to the kitchen" : "sent to the kitchen, not paid yet"}`; $("#posDone").hidden = false;
    clearTimeout(send.t); send.t = setTimeout(() => ($("#posDone").hidden = true), 8000);
  } catch (e) {
    const why = { sold_out: "Something just sold out. Check the order.", flavors: "Pick the flavors again for one of the items.", dips: "Pick the dips again for one of the items.", phone: "Check the mobile number (09XX XXX XXXX).", qty: "Check the quantities.", name: "Type the customer's name first." }[e.code];
    K.toast(why || (charge ? "Could not send the order. Nothing was charged, try again." : "Could not send the order. Try again."));
  } finally { busy = false; draw(); }
}
})();
