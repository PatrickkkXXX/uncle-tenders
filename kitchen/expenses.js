/* Expenses tab: record costs, bills to pay with due dates, repeating monthly bills. */
(() => {
const { esc, peso, dayKey } = UT;
const $ = (s) => document.querySelector(s);
let K = null, LIST = [], CATS = ["Ingredients", "Packaging", "Rent", "Utilities", "Salaries", "Gas / LPG", "Equipment", "Marketing", "Other"], MONTH = dayKey(Date.now()).slice(0, 7);
const today = () => dayKey(Date.now());
const nice = (d) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
const dd = (a, b) => Math.round((new Date(a + "T00:00:00Z") - new Date(b + "T00:00:00Z")) / 864e5);
document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; load(); setInterval(load, 300000); });
document.addEventListener("tab-expenses", () => { if (K) load(); });
async function load() { try { const r = await K.call("admin/expenses"); LIST = r.list || []; CATS = r.cats || CATS; render(); } catch (e) { $("#expBody").innerHTML = '<p class="backend">Could not load expenses.</p>'; } }
async function save(body, msg) { try { const r = await K.call("admin/expenses", { method: "POST", body }); LIST = r.list; render(); K.toast(msg || "Saved"); return true; } catch (e) { K.toast(e.code === "amount" ? "Enter an amount" : "Could not save"); return false; } }

function render() {
  const t = today(), unpaid = LIST.filter((e) => e.status === "unpaid").sort((a, b) => (a.due || a.date).localeCompare(b.due || b.date));
  const urgent = unpaid.filter((e) => dd(e.due || e.date, t) <= 3).length;
  const bb = $("#billBadge"); bb.hidden = !urgent; bb.textContent = urgent;
  const mon = LIST.filter((e) => e.date.startsWith(MONTH)).sort((a, b) => b.date.localeCompare(a.date));
  const prevM = (() => { const d = new Date(MONTH + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  const tot = mon.reduce((a, e) => a + e.amt, 0), prevTot = LIST.filter((e) => e.date.startsWith(prevM)).reduce((a, e) => a + e.amt, 0);
  const byCat = {}; mon.forEach((e) => (byCat[e.cat] = (byCat[e.cat] || 0) + e.amt));
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]), mx = Math.max(1, ...cats.map((c) => c[1]));
  const dueTxt = (e) => { const d = dd(e.due || e.date, t); return d < 0 ? [`Overdue ${-d} day${d === -1 ? "" : "s"}`, "over"] : d === 0 ? ["Due today", "over"] : d <= 3 ? [`Due in ${d} day${d === 1 ? "" : "s"}`, "soon"] : [`Due ${nice(e.due || e.date)}`, ""]; };

  $("#expBody").innerHTML = `
  <div class="grid2">
    <div class="panel"><h3>Bills to pay</h3>${unpaid.length ? unpaid.map((e) => { const [txt, cls] = dueTxt(e); return `<div class="bill"><div><strong>${esc(e.desc)}</strong> <span class="backend">· ${esc(e.cat)}${e.repeat ? " · repeats monthly" : ""}</span><div class="due ${cls}">${txt}</div></div><b class="num">${peso(e.amt)}</b><div style="display:flex;gap:6px"><button class="btn sm" data-pay="${esc(e.id)}">Mark paid</button><button class="btn sm ghost" data-del="${esc(e.id)}" aria-label="Delete">×</button></div></div>`; }).join("") + `<p style="margin:10px 0 0;font-weight:800">Total to pay: ${peso(unpaid.reduce((a, e) => a + e.amt, 0))}</p>` : '<p class="backend">No bills waiting. Add rent, electricity, water or supplier bills below with a due date.</p>'}</div>
    <div class="panel"><h3>Add an expense or bill</h3>
      <div class="formgrid">
        <div class="f"><label for="xDesc">What for</label><input id="xDesc" type="text" maxlength="80" placeholder="e.g. Meralco, chicken supplier"></div>
        <div class="f"><label for="xAmt">Amount (₱)</label><input id="xAmt" type="text" inputmode="decimal" placeholder="0"></div>
        <div class="f"><label for="xCat">Category</label><select id="xCat">${CATS.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>
        <div class="f"><label for="xDate">Date</label><input id="xDate" type="date" value="${t}"></div>
        <div class="f"><label for="xStatus">Status</label><select id="xStatus"><option value="paid">Already paid</option><option value="unpaid">To pay (bill)</option></select></div>
        <div class="f" id="xDueF" hidden><label for="xDue">Due date</label><input id="xDue" type="date"></div>
      </div>
      <label class="toggle" id="xRepF" hidden style="margin-top:10px"><input type="checkbox" id="xRep"> Repeats every month (rent, salaries, internet)</label>
      <div style="margin-top:12px"><button class="btn" id="xAdd">Add</button></div>
    </div>
  </div>
  <div class="panel">
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">Expenses for <input type="month" id="xMonth" value="${MONTH}" style="width:auto;display:inline-block;padding:6px 10px"></h3><div><strong style="font-size:22px">${peso(Math.round(tot))}</strong> <span class="backend">${prevTot ? `${tot >= prevTot ? "▲" : "▼"} ${Math.abs(Math.round(((tot - prevTot) / prevTot) * 100))}% vs last month` : ""}</span></div></div>
    <div style="margin:12px 0">${cats.map(([k, v]) => `<div class="brow"><span>${esc(k)}</span><div><div class="b" style="width:${Math.max(4, (v / mx) * 100)}%"></div></div><span class="num">${peso(Math.round(v))}</span></div>`).join("") || '<p class="backend">Nothing recorded this month.</p>'}</div>
    ${mon.length ? `<div class="scroll"><table class="dt"><thead><tr><th>Date</th><th>What for</th><th>Category</th><th>Status</th><th class="n">Amount</th><th></th></tr></thead><tbody>${mon.map((e) => `<tr><td>${nice(e.date)}</td><td>${esc(e.desc)}${e.src === "drawer" ? `<br><small class="backend">Paid from the cash drawer${e.by ? ` by ${esc(e.by)}` : ""}${e.note ? ` · ${esc(e.note)}` : ""}</small>` : ""}</td><td>${esc(e.cat)}</td><td>${e.status === "paid" ? '<span class="tagc reg">Paid</span>' : '<span class="tagc lap">To pay</span>'}</td><td class="n">${peso(e.amt)}</td><td class="n"><button class="linkb" data-del="${esc(e.id)}">Delete</button></td></tr>`).join("")}</tbody></table></div>` : ""}
  </div>`;
  const st = $("#xStatus"); st.onchange = () => { $("#xDueF").hidden = $("#xRepF").hidden = st.value !== "unpaid"; if (st.value === "unpaid" && !$("#xDue").value) $("#xDue").value = $("#xDate").value; };
  $("#xMonth").onchange = (e) => { MONTH = e.target.value || MONTH; render(); };
  $("#xAdd").onclick = async () => {
    const amt = parseFloat(($("#xAmt").value || "").replace(/[,₱\s]/g, ""));
    if (!(amt > 0)) { K.toast("Enter an amount"); $("#xAmt").focus(); return; }
    const ok = await save({ desc: $("#xDesc").value, amt, cat: $("#xCat").value, date: $("#xDate").value, status: st.value, due: st.value === "unpaid" ? $("#xDue").value : "", repeat: st.value === "unpaid" && $("#xRep").checked }, st.value === "unpaid" ? "Bill added" : "Expense added");
    if (ok) { $("#xDesc").value = ""; $("#xAmt").value = ""; }
  };
}
$("#expBody").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.pay) { b.disabled = true; try { const r = await K.call(`admin/expenses/${encodeURIComponent(b.dataset.pay)}/pay`, { method: "POST" }); LIST = r.list; render(); K.toast("Marked paid"); } catch (err) { b.disabled = false; K.toast("Could not save"); } }
  else if (b.dataset.del) {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again"; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = b.classList.contains("linkb") ? "Delete" : "×"; } }, 3000); return; }
    try { const r = await K.call(`admin/expenses/${encodeURIComponent(b.dataset.del)}`, { method: "DELETE" }); LIST = r.list; render(); K.toast("Deleted"); } catch (err) { K.toast("Could not delete"); }
  }
});
/* ---------- monthly Excel download ---------- */
$("#expDl").onclick = async () => {
  const ym = await XL.pickMonth("Download expenses", "Every expense and bill for the month, totals by category, and all bills not paid yet.");
  if (ym) XL.busy($("#expDl"), async () => { await load(); await expFile(ym); });
};
async function expFile(ym) {
  const b = (v) => ({ v, b: true }), m = (v) => ({ v: v || 0, m: true }), bm = (v) => ({ v: v || 0, m: true, b: true });
  const day = (t) => (t ? UT.dayKey(t) : "");
  const mon = LIST.filter((e) => e.date.startsWith(ym)).sort((a, c) => a.date.localeCompare(c.date));
  const tot = mon.reduce((a, e) => a + e.amt, 0), paid = mon.filter((e) => e.status === "paid").reduce((a, e) => a + e.amt, 0);
  const rows = [["Date", "What for", "Category", "Amount", "Status", "Due date", "Paid on", "Repeats monthly"].map(b),
    ...mon.map((e) => [e.date, e.src === "drawer" ? `${e.desc} (cash drawer${e.by ? ", " + e.by : ""})` : e.desc, e.cat, m(e.amt), e.status === "paid" ? "Paid" : "Not paid", e.due || "", e.status === "paid" ? day(e.paidAt) : "", e.repeat ? "Yes" : ""]),
    [], [b("Total"), "", "", bm(tot)], ["Paid", "", "", m(paid)], ["Not paid yet", "", "", m(tot - paid)]];
  const byCat = {}; mon.forEach((e) => (byCat[e.cat] = (byCat[e.cat] || 0) + e.amt));
  const cats = [["Category", "Total", "Share of month"].map(b), ...Object.entries(byCat).sort((a, c) => c[1] - a[1]).map(([c, v]) => [c, m(v), `${tot ? Math.round((v / tot) * 100) : 0}%`]), [b("Total"), bm(tot), ""]];
  const unpaid = LIST.filter((e) => e.status === "unpaid").sort((a, c) => (a.due || a.date).localeCompare(c.due || c.date));
  const bills = [["Due date", "What for", "Category", "Amount", "Repeats monthly"].map(b), ...unpaid.map((e) => [e.due || e.date, e.desc, e.cat, m(e.amt), e.repeat ? "Yes" : ""]), [b("Total"), "", "", bm(unpaid.reduce((a, e) => a + e.amt, 0))]];
  await XL.download(`uncle-tenders-expenses-${ym}.xlsx`, [
    { name: XL.monthName(ym), widths: [12, 36, 16, 13, 10, 12, 12, 15], rows, freeze: 1 },
    { name: "By category", widths: [20, 14, 15], rows: cats, freeze: 1 },
    { name: "Bills not paid", widths: [12, 36, 16, 13, 15], rows: bills, freeze: 1 },
  ]);
}
})();
