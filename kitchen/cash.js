/* Cash drawer tab (cashier and owner pages): opening cash, borrowed cash, closing count, over/short. */
(() => {
const { esc, peso } = UT;
const $ = (s) => document.querySelector(s);
const ROLE = document.body.dataset.role || "owner";
let K = null, D = null, DAY = "", busy = false;
const BILLS = [1000, 500, 200, 100, 50, 20, 10, 5, 1];
const ls = { get: (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const tm = (t) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(t));
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "long", day: "numeric", timeZone: "UTC" });
const pesoC = (n) => "₱" + Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });

document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; const v = $("#cashView"); if (v && !v.hidden) load(); });
document.addEventListener("tab-cash", () => { if (K) load().then(() => { if (WANT_EXP) { WANT_EXP = false; openExpense(); } }); });
/* "+ Expense" (top bar or Cash drawer): open the form and put the cursor in Amount */
let WANT_EXP = false;
function openExpense() {
  const det = $("#expAdd"); if (!det) return;
  det.open = true; $("#expPanel").scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => { const a = $("#cxAmt"); if (a) a.focus(); }, 300);
}
document.addEventListener("kitchen-ready", () => {
  const h = $("#hdrExpense"); if (!h) return; h.hidden = false;
  h.onclick = () => { if (!$("#cashView").hidden && $("#expAdd")) return openExpense(); WANT_EXP = true; K.showTab("cash"); };
});

async function load(day) {
  const box = $("#cashBody"); if (!box || !K) return;
  if (day !== undefined) DAY = day;
  try { D = await K.call(`admin/cash${DAY ? `?day=${DAY}` : ""}`); DAY = D.day; draw(); }
  catch (e) { box.innerHTML = '<p class="backend">Could not load the cash drawer. Check the internet and try again.</p>'; }
}
const canEdit = () => ROLE === "owner" || (D.day === D.today && !D.closing);
const counter = (id) => `<details class="bills"><summary>Count by bills and coins</summary><div class="bgrid2">${BILLS.map((v) => `<label><span>₱${v}</span><input type="number" min="0" step="1" inputmode="numeric" data-bill="${v}" data-for="${id}" placeholder="0"></label>`).join("")}</div></details>`;
const nameF = (id) => `<div class="f"><label for="${id}">Your name</label><input id="${id}" type="text" maxlength="40" value="${esc(ls.get("ut-cash-name"))}" placeholder="e.g. Ana"></div>`;
const stamp = (x) => `<small class="backend">${esc(x.name || "")} · ${tm(x.at)}</small>`;

function draw() {
  const box = $("#cashBody"), d = D, edit = canEdit();
  const diffTxt = d.diff === null ? "—" : d.diff === 0 ? "Exact" : d.diff > 0 ? `Over ${pesoC(d.diff)}` : `Short ${pesoC(-d.diff)}`;
  const diffCls = d.diff === null ? "" : d.diff === 0 ? "ok" : d.diff > 0 ? "over" : "short";
  box.innerHTML = `
  <div class="ohead"><div><h1>Cash drawer</h1><div class="backend">${nice(d.day)}${d.day === d.today ? " · today" : ""}${d.closing ? " · closed" : ""}</div></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${edit ? '<button class="btn" id="expQuick" type="button">+ Expense</button>' : ""}${ROLE === "owner" ? `<input type="date" id="cashDay" value="${d.day}" max="${d.today}" aria-label="Day">` : ""}</div></div>
  <div class="stats cstats">
    <div class="stat"><small>Opening cash</small><b>${d.opening ? pesoC(d.opening.amt) : "—"}</b></div>
    <div class="stat"><small>Cash sales</small><b>${pesoC(d.cashSales)}</b></div>
    <div class="stat"><small>Borrowed, not returned</small><b>${d.borrowedOut ? "− " + pesoC(d.borrowedOut) : "₱0"}</b></div>
    <div class="stat"><small>Expenses paid</small><b>${d.spent ? "− " + pesoC(d.spent) : "₱0"}</b></div>
    <div class="stat hl"><small>Should be in drawer</small><b>${pesoC(d.expected)}</b></div>
    <div class="stat"><small>Counted</small><b>${d.closing ? pesoC(d.closing.amt) : "—"}</b></div>
    <div class="stat ${diffCls}"><small>Over / short</small><b>${diffTxt}</b></div>
  </div>
  <div class="cgrid">
    <section class="panel"><h3>1. Opening cash</h3>
      ${d.opening && !(edit && box.dataset.editOpen) ? `<p class="cbig">${pesoC(d.opening.amt)}</p>${stamp(d.opening)}${edit ? `<div><button class="linkb" id="openEdit">Change</button></div>` : ""}`
        : edit ? `<p class="backend" style="margin-top:0">Count the money in the drawer before the first order.</p>
          <div class="f"><label for="openAmt">Amount (₱)</label><input id="openAmt" type="number" min="0" step="0.01" inputmode="decimal" value="${d.opening ? d.opening.amt : ""}"></div>${counter("openAmt")}${nameF("openName")}
          <button class="btn" id="openSave">Save opening cash</button>` : '<p class="backend">Not entered.</p>'}
    </section>
    <section class="panel"><h3>2. Borrowed cash</h3>
      ${d.borrowed.length ? `<div class="blist">${d.borrowed.map((x) => `<div class="brow ${x.returned ? "back" : ""}"><div><b>${esc(x.who)}</b> <span class="amt">${pesoC(x.amt)}</span>${x.note ? `<br><small>${esc(x.note)}</small>` : ""}<br><small class="backend">${tm(x.at)} · ${esc(x.name || "")}${x.returned ? ` · returned ${tm(x.returnedAt)}` : ""}</small></div>
        <div class="bact">${x.returned ? '<span class="chipst ok">Returned</span>' : '<span class="chipst out">Not returned</span>'}${edit ? `<button class="btn sm ghost" data-ret="${x.id}" data-to="${x.returned ? "0" : "1"}">${x.returned ? "Undo" : "Returned"}</button>` : ""}${ROLE === "owner" ? `<button class="linkb" data-bdel="${x.id}">Remove</button>` : ""}</div></div>`).join("")}</div>
        <p class="backend" style="margin:8px 0 0">Total borrowed today: <b>${pesoC(d.borrowedTotal)}</b>${d.borrowedOut ? ` · still out: <b style="color:var(--red)">${pesoC(d.borrowedOut)}</b>` : ""}</p>` : '<p class="backend" style="margin-top:0">No cash borrowed today.</p>'}
      ${edit ? `<details class="badd" ${d.borrowed.length ? "" : "open"}><summary>Add borrowed cash</summary>
        <div class="formgrid"><div class="f"><label for="bAmt">Amount (₱)</label><input id="bAmt" type="number" min="0" step="0.01" inputmode="decimal"></div>
        <div class="f"><label for="bWho">Who borrowed</label><input id="bWho" type="text" maxlength="40" placeholder="e.g. Kuya Ben"></div></div>
        <div class="f" style="margin-top:10px"><label for="bNote">Reason <small class="backend">optional</small></label><input id="bNote" type="text" maxlength="120" placeholder="e.g. bought ice, vale"></div>
        ${nameF("bName")}<button class="btn" id="bSave">Save borrowed cash</button></details>` : ""}
    </section>
    <section class="panel" id="expPanel"><h3>3. Expenses <small class="backend">bought with drawer money</small></h3>
      ${(d.expenses || []).length ? `<div class="blist">${d.expenses.map((x) => `<div class="brow exp"><div><b>${esc(x.desc)}</b> <span class="amt">${pesoC(x.amt)}</span><br><small>${esc(x.cat)}${x.sup ? ` · ${esc(x.sup)}` : ""}${x.note ? ` · ${esc(x.note)}` : ""}</small><br><small class="backend">${tm(x.paidAt)} · ${esc(x.by || "")}</small></div>
        <div class="bact">${x.photo ? `<button class="btn sm ghost" data-xrc="${x.id}">🧾 Receipt</button>` : ""}${edit ? `<button class="linkb" data-xdel="${x.id}">Remove</button>` : ""}</div></div>`).join("")}</div>
        <p class="backend" style="margin:8px 0 0">Total paid from the drawer today: <b>${pesoC(d.spent)}</b></p>` : '<p class="backend" style="margin-top:0">Nothing bought with drawer money today.</p>'}
      ${edit ? `<details class="badd" id="expAdd" ${(d.expenses || []).length ? "" : "open"}><summary>Add expense</summary>
        <div class="formgrid"><div class="f"><label for="cxAmt">Amount (₱)</label><input id="cxAmt" type="number" min="0" step="0.01" inputmode="decimal"></div>
        <div class="f"><label for="cxDesc">What was bought</label><input id="cxDesc" type="text" maxlength="80" placeholder="e.g. ice, cooking oil, tissue"></div></div>
        ${EXPUI.fields("cx", d.cats || ["Ingredients", "Packaging", "Other"], d.sups || [], "Ingredients")}
        <div class="f"><label for="cxNote">Note <small class="backend">optional</small></label><input id="cxNote" type="text" maxlength="120" placeholder="e.g. receipt no."></div>
        ${nameF("cxName")}<button class="btn" id="cxSave">Save expense</button></details>` : ""}
    </section>
    <section class="panel"><h3>4. Closing cash</h3>
      ${d.closing ? `<p class="cbig">${pesoC(d.closing.amt)}</p>${stamp(d.closing)}<p class="cdiff ${diffCls}">${diffTxt}</p>
          ${ROLE === "owner" ? `<button class="linkb" id="reopen">Undo closing</button>` : '<p class="backend">Closed. Only the owner can change it now.</p>'}`
        : edit ? `<p class="backend" style="margin-top:0">At the end of the day, count all the money in the drawer.</p>
          <div class="f"><label for="closeAmt">Counted (₱)</label><input id="closeAmt" type="number" min="0" step="0.01" inputmode="decimal"></div>${counter("closeAmt")}
          <p class="cprev" id="closePrev">Should be ${pesoC(d.expected)}</p>${nameF("closeName")}
          <button class="btn" id="closeSave">Count and close</button>` : '<p class="backend">Not closed.</p>'}
    </section>
  </div>
  ${d.log && d.log.length ? `<details class="panel clog"><summary><b>History</b> <small class="backend">${d.log.length} change${d.log.length === 1 ? "" : "s"}</small></summary><ul>${d.log.slice().reverse().map((l) => `<li><small class="backend">${tm(l.at)}</small> ${esc(l.what)} <small class="backend">· ${esc(l.name || l.by)}</small></li>`).join("")}</ul></details>` : ""}
  <p class="backend">Cash sales are orders marked paid by cash. GCash, Maya, card and QR Ph payments don't go into the drawer.</p>`;
  box.dataset.editOpen = "";
  wire();
}
function wire() {
  const day = $("#cashDay"); if (day) day.onchange = () => load(day.value);
  const oe = $("#openEdit"); if (oe) oe.onclick = () => { $("#cashBody").dataset.editOpen = "1"; draw(); };
  /* bill counters fill the amount */
  document.querySelectorAll("#cashBody [data-bill]").forEach((i) => (i.oninput = () => {
    const id = i.dataset.for, t = [...document.querySelectorAll(`#cashBody [data-for="${id}"]`)].reduce((a, x) => a + (+x.value || 0) * +x.dataset.bill, 0);
    $("#" + id).value = t || ""; $("#" + id).dispatchEvent(new Event("input"));
  }));
  const ca = $("#closeAmt"); if (ca) ca.oninput = () => { const v = ca.value === "" ? null : Math.round((+ca.value - D.expected) * 100) / 100, p = $("#closePrev"); p.className = "cprev " + (v === null ? "" : v === 0 ? "ok" : v > 0 ? "over" : "short"); p.textContent = v === null ? `Should be ${pesoC(D.expected)}` : v === 0 ? `Exact. Should be ${pesoC(D.expected)}` : `${v > 0 ? "Over" : "Short"} ${pesoC(Math.abs(v))} (should be ${pesoC(D.expected)})`; };
  const go = async (path, body, msg, method = "POST") => {
    if (busy) return; busy = true;
    if (body && body.name !== undefined) ls.set("ut-cash-name", body.name);
    try { D = await K.call(`admin/cash/${path}?day=${D.day}`, { method, body }); K.toast(msg); draw(); return true; }
    catch (e) { K.toast({ too_big: "The receipt photo is too big. Retake it.", bad_image: "That photo didn't work. Retake it.", amount: "Type the amount.", desc: "Type what was bought.", who: "Type who borrowed it.", closed: "The day is already closed. Ask the owner.", forbidden: "Only the owner can do that." }[e.code] || "Couldn't save. Try again."); }
    finally { busy = false; }
  };
  const v = (id) => ($(id) ? $(id).value : "");
  const os = $("#openSave"); if (os) os.onclick = () => { if (v("#openAmt") === "") return K.toast("Type the opening cash."); go("open", { amt: v("#openAmt"), name: v("#openName").trim() }, "Opening cash saved"); };
  const qx = $("#expQuick"); if (qx) qx.onclick = () => openExpense();
  EXPUI.wire($("#cashBody"), "cx", K.toast);
  const xs = $("#cxSave"); if (xs) xs.onclick = async () => {
    if (!(+v("#cxAmt") > 0)) return K.toast("Type the amount.");
    if (!v("#cxDesc").trim()) return K.toast("Type what was bought.");
    if (busy) return;
    const ok = await go("expense", { amt: v("#cxAmt"), desc: v("#cxDesc").trim(), ...EXPUI.read("cx"), note: v("#cxNote").trim(), name: v("#cxName").trim() }, "Expense saved. It's also in the owner's Expenses.");
    if (ok) { EXPUI.reset("cx"); draw(); }
  };
  document.querySelectorAll("#cashBody [data-xrc]").forEach((b) => (b.onclick = () => EXPUI.show(`admin/cash/expense/${encodeURIComponent(b.dataset.xrc)}/photo?day=${D.day}`, K, "Receipt")));
  document.querySelectorAll("#cashBody [data-xdel]").forEach((b) => (b.onclick = () => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; } go(`expense/${b.dataset.xdel}`, null, "Expense removed", "DELETE"); }));
  const bs = $("#bSave"); if (bs) bs.onclick = () => go("borrow", { amt: v("#bAmt"), who: v("#bWho").trim(), note: v("#bNote").trim(), name: v("#bName").trim() }, "Borrowed cash saved");
  const cs = $("#closeSave"); if (cs) cs.onclick = () => {
    if (v("#closeAmt") === "") return K.toast("Type the money you counted.");
    if (cs.dataset.sure !== "1") { cs.dataset.sure = "1"; cs.textContent = "Tap again to close the day"; setTimeout(() => { cs.dataset.sure = ""; cs.textContent = "Count and close"; }, 4000); return; }
    go("close", { amt: v("#closeAmt"), name: v("#closeName").trim() }, "Day closed");
  };
  const ro = $("#reopen"); if (ro) ro.onclick = () => { if (ro.dataset.sure !== "1") { ro.dataset.sure = "1"; ro.textContent = "Tap again to undo closing"; return; } go("reopen", {}, "Closing removed"); };
  document.querySelectorAll("#cashBody [data-ret]").forEach((b) => (b.onclick = () => go(`borrow/${b.dataset.ret}`, { returned: b.dataset.to === "1", name: ls.get("ut-cash-name") }, b.dataset.to === "1" ? "Marked returned" : "Marked not returned", "PATCH")));
  document.querySelectorAll("#cashBody [data-bdel]").forEach((b) => (b.onclick = () => { if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; } go(`borrow/${b.dataset.bdel}`, null, "Removed", "DELETE"); }));
}
})();
