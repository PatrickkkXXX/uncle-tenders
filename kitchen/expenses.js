/* Expenses tab: record costs, bills to pay with due dates, repeating monthly bills,
   suppliers, receipt photos, and charts of where the money goes. */
(() => {
const { esc, peso, dayKey } = UT;
const $ = (s) => document.querySelector(s);
let K = null, LIST = [], CATS = ["Ingredients", "Packaging", "Rent", "Utilities", "Salaries", "Gas / LPG", "Equipment", "Marketing", "Other"], SUPS = [], MONTH = dayKey(Date.now()).slice(0, 7), EDIT = null;
const today = () => dayKey(Date.now());
const nice = (d) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const dd = (a, b) => Math.round((new Date(a + "T00:00:00Z") - new Date(b + "T00:00:00Z")) / 864e5);
const addM = (ym, n) => { const d = new Date(ym + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const mName = (ym, long) => new Date(ym + "-01T00:00:00Z").toLocaleDateString("en-PH", { month: long ? "long" : "short", timeZone: "UTC", ...(long ? { year: "numeric" } : {}) });
/* each category keeps its color by its place in the owner's list (8 colors; the 9th and later share gray) */
const color = (c) => { const i = CATS.indexOf(c); return i >= 0 && i < 8 ? `var(--x${i + 1})` : "var(--xo)"; };
const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const short = (n) => (n >= 1e6 ? `₱${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `₱${+(n / 1e3).toFixed(1)}k` : `₱${Math.round(n)}`);
const sumBy = (list, key) => { const o = {}; list.forEach((e) => { const k = e[key] || ""; o[k] = (o[k] || 0) + e.amt; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
const pct = (v, t) => (t ? Math.round((v / t) * 100) : 0);
document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; load(); setInterval(load, 300000); });
document.addEventListener("tab-expenses", () => { if (K) load(); });
const take = (r) => { LIST = r.list || LIST; if (r.cats) CATS = r.cats; if (r.sups) SUPS = r.sups; };
async function load() { try { take(await K.call("admin/expenses")); render(); } catch (e) { $("#expBody").innerHTML = '<p class="backend">Could not load expenses.</p>'; } }
const ERR = { amount: "Enter an amount", too_big: "The receipt photo is too big. Retake it.", bad_image: "That photo didn't work. Retake it.", cats: "Keep at least one category" };
async function save(body, msg) { try { take(await K.call("admin/expenses", { method: "POST", body })); K.toast(msg || "Saved"); return true; } catch (e) { K.toast(ERR[e.code] || "Could not save"); return false; } }

/* ---------- charts ---------- */
function catBars(cats, tot) {
  if (!cats.length) return '<p class="backend">Nothing recorded this month.</p>';
  const mx = cats[0][1];
  return `<div class="xbars">${cats.map(([k, v]) => `<div class="xbar" data-tip="${esc(k)}: ${peso(Math.round(v))} · ${pct(v, tot)}% of the month"><span class="xl"><i style="background:${color(k)}"></i>${esc(k)}</span><div class="xtrack"><div style="width:${Math.max(1.5, (v / mx) * 100)}%;background:${color(k)}"></div></div><span class="num">${peso(Math.round(v))} <small class="backend">${pct(v, tot)}%</small></span></div>`).join("")}</div>`;
}
function monthCols() {
  const months = Array.from({ length: 6 }, (_, i) => addM(MONTH, i - 5));
  const data = months.map((m) => { const l = LIST.filter((e) => e.date.startsWith(m)); return { m, tot: l.reduce((a, e) => a + e.amt, 0), cats: sumBy(l, "cat") }; });
  if (!data.some((d) => d.tot)) return '<p class="backend">No expenses in the last 6 months.</p>';
  const top = niceMax(Math.max(...data.map((d) => d.tot)));
  const seen = new Set(data.flatMap((d) => d.cats.map(([k]) => k)));
  const legend = [...CATS.filter((c) => seen.has(c)), ...[...seen].filter((k) => !CATS.includes(k))];
  return `<div class="xcols" role="img" aria-label="Expenses by category, last 6 months">
    <div class="xgl" style="bottom:100%"><span>${short(top)}</span></div><div class="xgl" style="bottom:50%"><span>${short(top / 2)}</span></div><div class="xgl" style="bottom:0"><span>₱0</span></div>
    ${data.map((d) => `<div class="xcol${d.m === MONTH ? " cur" : ""}"><div class="xstack" style="height:${(d.tot / top) * 100}%">${d.cats.slice().reverse().map(([k, v]) => `<div style="flex:${v};background:${color(k)}" data-tip="${mName(d.m, true)} · ${esc(k)}: ${peso(Math.round(v))} (${pct(v, d.tot)}%) · month total ${peso(Math.round(d.tot))}"></div>`).join("")}</div><button class="xml" type="button" data-month="${d.m}">${mName(d.m)}</button></div>`).join("")}
  </div>
  <div class="xleg">${legend.map((c) => `<span><i style="background:${color(c)}"></i>${esc(c)}</span>`).join("")}</div>`;
}
function supBars(mon) {
  const s = sumBy(mon, "sup"), named = s.filter(([k]) => k), none = s.find(([k]) => !k);
  if (!named.length) return '<p class="backend">No suppliers picked this month yet. Tap a supplier button when adding an expense.</p>';
  const mx = named[0][1], top = named.slice(0, 8), rest = named.slice(8).reduce((a, x) => a + x[1], 0);
  return `<div class="xbars">${top.map(([k, v]) => `<div class="xbar" data-tip="${esc(k)}: ${peso(Math.round(v))}"><span class="xl">${esc(k)}</span><div class="xtrack"><div style="width:${Math.max(1.5, (v / mx) * 100)}%;background:var(--x1)"></div></div><span class="num">${peso(Math.round(v))}</span></div>`).join("")}</div>
    ${rest ? `<p class="backend" style="margin:6px 0 0">Other suppliers: ${peso(Math.round(rest))}</p>` : ""}${none ? `<p class="backend" style="margin:6px 0 0">No supplier picked: ${peso(Math.round(none[1]))}</p>` : ""}`;
}
/* owner: edit the category list and supplier buttons */
function editor() {
  const E = EDIT || { cats: CATS, sups: SUPS };
  const list = (k, items, ph) => `<div class="flchips">${items.map((c, i) => `<span>${esc(c)}<button type="button" data-erm="${k}:${i}" aria-label="Remove ${esc(c)}">×</button></span>`).join("") || '<small class="backend">None yet</small>'}</div>
    <div style="display:flex;gap:8px"><input type="text" id="eAdd-${k}" maxlength="${k === "cats" ? 30 : 40}" placeholder="${ph}"><button class="btn sm ghost" type="button" data-eadd="${k}">Add</button></div>`;
  return `<details class="panel" id="xEdit" ${EDIT ? "open" : ""}><summary><b>Edit categories and suppliers</b> <small class="backend">the buttons you and the cashier tap</small></summary>
    <div class="grid2" style="margin-top:12px"><div><h4 style="margin:0 0 6px">Categories</h4>${list("cats", E.cats, "New category, e.g. Ice")}</div>
    <div><h4 style="margin:0 0 6px">Suppliers</h4>${list("sups", E.sups, "New supplier, e.g. Puregold")}<p class="backend" style="margin:6px 0 0">New suppliers typed in when adding an expense are added here by themselves.</p></div></div>
    <p class="backend">The first 8 categories each get their own color in the charts. Removing a category doesn't change expenses already saved.</p>
    <div style="display:flex;gap:8px"><button class="btn" type="button" id="eSave">Save buttons</button>${EDIT ? '<button class="btn ghost" type="button" id="eCancel">Cancel</button>' : ""}</div></details>`;
}

function render() {
  const t = today(), unpaid = LIST.filter((e) => e.status === "unpaid").sort((a, b) => (a.due || a.date).localeCompare(b.due || b.date));
  const urgent = unpaid.filter((e) => dd(e.due || e.date, t) <= 3).length;
  const bb = $("#billBadge"); bb.hidden = !urgent; bb.textContent = urgent;
  const mon = LIST.filter((e) => e.date.startsWith(MONTH)).sort((a, b) => b.date.localeCompare(a.date));
  const tot = mon.reduce((a, e) => a + e.amt, 0), prevTot = LIST.filter((e) => e.date.startsWith(addM(MONTH, -1))).reduce((a, e) => a + e.amt, 0);
  const cats = sumBy(mon, "cat"), sups = sumBy(mon, "sup").filter(([k]) => k);
  const dueTxt = (e) => { const d = dd(e.due || e.date, t); return d < 0 ? [`Overdue ${-d} day${d === -1 ? "" : "s"}`, "over"] : d === 0 ? ["Due today", "over"] : d <= 3 ? [`Due in ${d} day${d === 1 ? "" : "s"}`, "soon"] : [`Due ${nice(e.due || e.date)}`, ""]; };
  /* keep what's typed in the add form when the page redraws */
  const keep = {}; ["xDesc", "xAmt", "xDate", "xStatus", "xDue"].forEach((id) => { const el = $("#" + id); if (el) keep[id] = el.value; });
  const kRep = $("#xRep") ? $("#xRep").checked : false;

  $("#expBody").innerHTML = `
  <div class="grid2" style="align-items:start">
    <div class="panel"><h3>Bills to pay</h3>${unpaid.length ? unpaid.map((e) => { const [txt, cls] = dueTxt(e); return `<div class="bill"><div><strong>${esc(e.desc)}</strong> <span class="backend">· ${esc(e.cat)}${e.sup ? ` · ${esc(e.sup)}` : ""}${e.repeat ? " · repeats monthly" : ""}</span><div class="due ${cls}">${txt}</div></div><b class="num">${peso(e.amt)}</b><div style="display:flex;gap:6px"><button class="btn sm" data-pay="${esc(e.id)}">Mark paid</button><button class="btn sm ghost" data-del="${esc(e.id)}" aria-label="Delete">×</button></div></div>`; }).join("") + `<p style="margin:10px 0 0;font-weight:800">Total to pay: ${peso(unpaid.reduce((a, e) => a + e.amt, 0))}</p>` : '<p class="backend">No bills waiting. Add rent, electricity, water or supplier bills below with a due date.</p>'}</div>
    <div class="panel"><h3>Add an expense or bill</h3>
      <div class="formgrid">
        <div class="f"><label for="xDesc">What for</label><input id="xDesc" type="text" maxlength="80" placeholder="e.g. electricity, chicken"></div>
        <div class="f"><label for="xAmt">Amount (₱)</label><input id="xAmt" type="text" inputmode="decimal" placeholder="0"></div>
        <div class="f"><label for="xDate">Date</label><input id="xDate" type="date" value="${t}"></div>
        <div class="f"><label for="xStatus">Status</label><select id="xStatus"><option value="paid">Already paid</option><option value="unpaid">To pay (bill)</option></select></div>
        <div class="f" id="xDueF" hidden><label for="xDue">Due date</label><input id="xDue" type="date"></div>
      </div>
      ${EXPUI.fields("ox", CATS, SUPS, CATS[0])}
      <label class="toggle" id="xRepF" hidden style="margin-top:10px"><input type="checkbox" id="xRep"> Repeats every month (rent, salaries, internet)</label>
      <div style="margin-top:12px"><button class="btn" id="xAdd">Add</button></div>
    </div>
  </div>
  ${editor()}
  <div class="panel">
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">Expenses for <input type="month" id="xMonth" value="${MONTH}" style="width:auto;display:inline-block;padding:6px 10px"></h3><div><strong style="font-size:22px">${peso(Math.round(tot))}</strong> <span class="backend">${prevTot ? `${tot >= prevTot ? "▲" : "▼"} ${Math.abs(pct(tot - prevTot, prevTot))}% vs last month` : ""}</span></div></div>
    <div class="stats xstats">
      <div class="stat"><small>Biggest category</small><b>${cats.length ? esc(cats[0][0]) : "—"}</b><small class="backend">${cats.length ? `${peso(Math.round(cats[0][1]))} · ${pct(cats[0][1], tot)}%` : ""}</small></div>
      <div class="stat"><small>Top supplier</small><b>${sups.length ? esc(sups[0][0]) : "—"}</b><small class="backend">${sups.length ? peso(Math.round(sups[0][1])) : ""}</small></div>
      <div class="stat"><small>Expenses</small><b>${mon.length}</b><small class="backend">${mon.filter((e) => e.photo).length} with receipt photo</small></div>
    </div>
    <div class="grid2 xdash">
      <div><h4>Where the money went</h4>${catBars(cats, tot)}</div>
      <div><h4>Last 6 months by category</h4>${monthCols()}</div>
    </div>
    <h4>By supplier</h4>${supBars(mon)}
    ${mon.length ? `<div class="scroll" style="margin-top:14px"><table class="dt"><thead><tr><th>Date</th><th>What for</th><th>Category</th><th>Supplier</th><th>Status</th><th class="n">Amount</th><th>Receipt</th><th></th></tr></thead><tbody>${mon.map((e) => `<tr><td>${nice(e.date)}</td><td>${esc(e.desc)}${e.src === "drawer" ? `<br><small class="backend">Paid from the cash drawer${e.by ? ` by ${esc(e.by)}` : ""}${e.note ? ` · ${esc(e.note)}` : ""}</small>` : ""}</td><td><span class="xdot" style="background:${color(e.cat)}"></span>${esc(e.cat)}</td><td>${esc(e.sup || "")}</td><td>${e.status === "paid" ? '<span class="tagc reg">Paid</span>' : '<span class="tagc lap">To pay</span>'}</td><td class="n">${peso(e.amt)}</td><td>${e.photo ? `<button class="linkb" data-rc="${esc(e.id)}">🧾 View</button>` : `<button class="linkb" data-rcadd="${esc(e.id)}">+ Add photo</button>`}</td><td class="n"><button class="linkb" data-del="${esc(e.id)}">Delete</button></td></tr>`).join("")}</tbody></table></div>` : ""}
  </div>
  <input type="file" accept="image/*" capture="environment" hidden id="xRcLater">`;
  Object.entries(keep).forEach(([id, v]) => { const el = $("#" + id); if (el && v !== undefined) el.value = v; });
  $("#xRep").checked = kRep;
  EXPUI.wire($("#expBody"), "ox", K.toast);
  const st = $("#xStatus"), dueUi = () => { $("#xDueF").hidden = $("#xRepF").hidden = st.value !== "unpaid"; };
  dueUi(); st.onchange = () => { dueUi(); if (st.value === "unpaid" && !$("#xDue").value) $("#xDue").value = $("#xDate").value; };
  $("#xMonth").onchange = (e) => { MONTH = e.target.value || MONTH; render(); };
  $("#xAdd").onclick = async () => {
    const amt = parseFloat(($("#xAmt").value || "").replace(/[,₱\s]/g, ""));
    if (!(amt > 0)) { K.toast("Enter an amount"); $("#xAmt").focus(); return; }
    const b = $("#xAdd"); b.disabled = true;
    const ok = await save({ desc: $("#xDesc").value, amt, ...EXPUI.read("ox"), date: $("#xDate").value, status: st.value, due: st.value === "unpaid" ? $("#xDue").value : "", repeat: st.value === "unpaid" && $("#xRep").checked }, st.value === "unpaid" ? "Bill added" : "Expense added");
    if (ok) { EXPUI.reset("ox"); $("#xDesc").value = ""; $("#xAmt").value = ""; render(); } else b.disabled = false;
  };
}
$("#expBody").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.pay) { b.disabled = true; try { take(await K.call(`admin/expenses/${encodeURIComponent(b.dataset.pay)}/pay`, { method: "POST" })); render(); K.toast("Marked paid"); } catch (err) { b.disabled = false; K.toast("Could not save"); } }
  else if (b.dataset.month) { MONTH = b.dataset.month; render(); }
  else if (b.dataset.rc) { const x = LIST.find((y) => y.id === b.dataset.rc); EXPUI.show(`admin/expenses/${encodeURIComponent(b.dataset.rc)}/photo`, K, x ? `${x.desc} · ${peso(x.amt)}` : "Receipt"); }
  else if (b.dataset.rcadd) {
    const inp = $("#xRcLater"), id = b.dataset.rcadd;
    inp.value = ""; inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try { const photo = await EXPUI.shrink(f); take(await K.call(`admin/expenses/${encodeURIComponent(id)}/photo`, { method: "POST", body: { photo } })); render(); K.toast("Receipt photo saved"); }
      catch (err) { K.toast(ERR[err.code] || "Could not save the photo"); }
    };
    inp.click();
  }
  else if (b.dataset.eadd || b.dataset.erm) {
    EDIT = EDIT || { cats: CATS.slice(), sups: SUPS.slice() };
    if (b.dataset.eadd) { const k = b.dataset.eadd, i = $(`#eAdd-${k}`), v = i.value.replace(/\s+/g, " ").trim(); if (!v) return i.focus(); if (!EDIT[k].some((x) => x.toLowerCase() === v.toLowerCase())) EDIT[k].push(v); }
    else { const [k, i] = b.dataset.erm.split(":"); EDIT[k].splice(+i, 1); }
    render();
  }
  else if (b.id === "eCancel") { EDIT = null; render(); }
  else if (b.id === "eSave") {
    const E = EDIT || { cats: CATS, sups: SUPS };
    if (!E.cats.length) return K.toast(ERR.cats);
    try { take(await K.call("admin/expenses/config", { method: "PUT", body: E })); EDIT = null; render(); K.toast("Buttons saved"); } catch (err) { K.toast(ERR[err.code] || "Could not save"); }
  }
  else if (b.dataset.del) {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = b.classList.contains("linkb") ? "Delete" : "×"; } }, 3000); return; }
    try { take(await K.call(`admin/expenses/${encodeURIComponent(b.dataset.del)}`, { method: "DELETE" })); render(); K.toast("Deleted"); } catch (err) { K.toast("Could not delete"); }
  }
});
$("#expBody").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id && e.target.id.startsWith("eAdd-")) { e.preventDefault(); const b = document.querySelector(`[data-eadd="${e.target.id.slice(5)}"]`); if (b) b.click(); } });
/* chart hover: one tooltip for every bar */
const TIP = document.createElement("div"); TIP.className = "xtip"; TIP.hidden = true; document.body.appendChild(TIP);
$("#expBody").addEventListener("pointermove", (e) => {
  const t = e.target.closest("[data-tip]"); if (!t) { TIP.hidden = true; return; }
  TIP.textContent = t.dataset.tip; TIP.hidden = false;
  const w = TIP.offsetWidth; TIP.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX - w / 2)) + "px"; TIP.style.top = Math.max(8, e.clientY - TIP.offsetHeight - 12) + "px";
});
$("#expBody").addEventListener("pointerleave", () => (TIP.hidden = true));

/* ---------- monthly Excel download ---------- */
$("#expDl").onclick = async () => {
  const ym = await XL.pickMonth("Download expenses", "Every expense and bill for the month, totals by category and supplier, and all bills not paid yet.");
  if (ym) XL.busy($("#expDl"), async () => { await load(); await expFile(ym); });
};
async function expFile(ym) {
  const b = (v) => ({ v, b: true }), m = (v) => ({ v: v || 0, m: true }), bm = (v) => ({ v: v || 0, m: true, b: true });
  const day = (t) => (t ? UT.dayKey(t) : "");
  const mon = LIST.filter((e) => e.date.startsWith(ym)).sort((a, c) => a.date.localeCompare(c.date));
  const tot = mon.reduce((a, e) => a + e.amt, 0), paid = mon.filter((e) => e.status === "paid").reduce((a, e) => a + e.amt, 0);
  const rows = [["Date", "What for", "Category", "Supplier", "Amount", "Status", "Due date", "Paid on", "Repeats monthly", "Receipt photo"].map(b),
    ...mon.map((e) => [e.date, e.src === "drawer" ? `${e.desc} (cash drawer${e.by ? ", " + e.by : ""})` : e.desc, e.cat, e.sup || "", m(e.amt), e.status === "paid" ? "Paid" : "Not paid", e.due || "", e.status === "paid" ? day(e.paidAt) : "", e.repeat ? "Yes" : "", e.photo ? "Yes" : ""]),
    [], [b("Total"), "", "", "", bm(tot)], ["Paid", "", "", "", m(paid)], ["Not paid yet", "", "", "", m(tot - paid)]];
  const share = (key, none) => { const o = {}; mon.forEach((e) => { const k = e[key] || none; o[k] = (o[k] || 0) + e.amt; }); return Object.entries(o).sort((a, c) => c[1] - a[1]).map(([c, v]) => [c, m(v), `${pct(v, tot)}%`]); };
  const cats = [["Category", "Total", "Share of month"].map(b), ...share("cat", "Other"), [b("Total"), bm(tot), ""]];
  const sups = [["Supplier", "Total", "Share of month"].map(b), ...share("sup", "(no supplier)"), [b("Total"), bm(tot), ""]];
  const unpaid = LIST.filter((e) => e.status === "unpaid").sort((a, c) => (a.due || a.date).localeCompare(c.due || c.date));
  const bills = [["Due date", "What for", "Category", "Supplier", "Amount", "Repeats monthly"].map(b), ...unpaid.map((e) => [e.due || e.date, e.desc, e.cat, e.sup || "", m(e.amt), e.repeat ? "Yes" : ""]), [b("Total"), "", "", "", bm(unpaid.reduce((a, e) => a + e.amt, 0))]];
  await XL.download(`uncle-tenders-expenses-${ym}.xlsx`, [
    { name: XL.monthName(ym), widths: [12, 36, 16, 18, 13, 10, 12, 12, 15, 13], rows, freeze: 1 },
    { name: "By category", widths: [20, 14, 15], rows: cats, freeze: 1 },
    { name: "By supplier", widths: [22, 14, 15], rows: sups, freeze: 1 },
    { name: "Bills not paid", widths: [12, 36, 16, 18, 13, 15], rows: bills, freeze: 1 },
  ]);
}
})();
