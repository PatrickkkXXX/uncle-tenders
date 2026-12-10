/* Sales tab: revenue, profit, peak hours, best sellers, payment split, end-of-day closing. */
(() => {
const { esc, peso, dayKey } = UT;
const $ = (s) => document.querySelector(s);
let K = null, R = "today", DATA = null;
const today = () => dayKey(Date.now());
const shift = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
function range(r) {
  const t = today();
  if (r === "today") return [t, t];
  if (r === "yesterday") return [shift(t, -1), shift(t, -1)];
  if (r === "7") return [shift(t, -6), t];
  if (r === "30") return [shift(t, -29), t];
  if (r === "month") return [t.slice(0, 8) + "01", t];
  if (r === "lastmonth") { const f = shift(t.slice(0, 8) + "01", -1); return [f.slice(0, 8) + "01", f]; }
  return [$("#sFrom").value || t, $("#sTo").value || t];
}
document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; if (!$("#salesView").hidden) load(); });
document.addEventListener("tab-sales", () => { if (K) load(); });
$("#rng").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (!b) return; R = b.dataset.r; load(); });
$("#sGo").onclick = () => { R = "custom"; load(); };
$("#printBtn").onclick = () => window.print();

async function load() {
  const [from, to] = range(R);
  document.querySelectorAll("#rng [data-r]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.r === R));
  $("#sFrom").value = from; $("#sTo").value = to; $("#sFrom").max = $("#sTo").max = today();
  $("#salesSub").textContent = from === to ? nice(from) : `${nice(from)} to ${nice(to)}`;
  try { DATA = await K.call(`admin/sales?from=${from}&to=${to}`); render(); }
  catch (e) { $("#salesBody").innerHTML = `<p class="backend">${e.code === "range_too_long" ? "Pick 93 days or fewer." : "Could not load sales. Try again."}</p>`; }
}
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
function chg(a, b, invert) { const p = pct(a, b); if (p === null) return '<div class="chg">no data before</div>'; const up = p >= 0; return `<div class="chg ${up !== !!invert ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(p)}% vs before</div>`; }

function render() {
  const D = DATA, days = D.days;
  const T = days.reduce((a, d) => { a.orders += d.orders; a.sales += d.sales; a.cancelled += d.cancelled; a.discount += d.discount; a.unpaid += d.unpaid; return a; }, { orders: 0, sales: 0, cancelled: 0, discount: 0, unpaid: 0 });
  const profit = T.sales - D.expenses.total, prevProfit = D.prev.sales - D.prev.expenses;
  const avg = T.orders ? T.sales / T.orders : 0, prevAvg = D.prev.orders ? D.prev.sales / D.prev.orders : 0;
  const via = {}; days.forEach((d) => Object.entries(d.via || {}).forEach(([k, v]) => (via[k] = (via[k] || 0) + v)));
  const pay = {}, mode = { dine: { n: 0, s: 0 }, takeout: { n: 0, s: 0 } }, hours = Array.from({ length: 24 }, () => ({ n: 0, s: 0 })), items = {}, phones = new Set(), tables = {};
  for (const d of days) {
    for (const [k, v] of Object.entries(d.pay)) { const p = pay[k] || (pay[k] = { n: 0, s: 0, paid: 0 }); p.n += v.n; p.s += v.s; p.paid += v.paid; }
    for (const k of ["dine", "takeout"]) { mode[k].n += d.mode[k].n; mode[k].s += d.mode[k].s; }
    d.hours.forEach((h, i) => { hours[i].n += h.n; hours[i].s += h.s; });
    for (const [k, v] of Object.entries(d.items)) { const it = items[k] || (items[k] = { q: 0, r: 0 }); it.q += v.q; it.r += v.r; }
    (d.phones || []).forEach((p) => phones.add(p));
    for (const [t, n] of Object.entries(d.tables || {})) tables[t] = (tables[t] || 0) + n;
  }
  const kpis = [
    ["Sales", peso(Math.round(T.sales)), chg(T.sales, D.prev.sales)],
    ["Orders", T.orders, chg(T.orders, D.prev.orders)],
    ["Average order", peso(Math.round(avg)), chg(avg, prevAvg)],
    ["Expenses", peso(Math.round(D.expenses.total)), chg(D.expenses.total, D.prev.expenses, true)],
    ["Estimated profit", (profit < 0 ? "−" : "") + peso(Math.abs(Math.round(profit))), chg(profit, prevProfit)],
    ["Rating", D.feedback.count ? `${D.feedback.avg.toFixed(1)} ★` : "–", `<div class="chg">${D.feedback.count} rating${D.feedback.count === 1 ? "" : "s"}</div>`],
  ];
  const single = days.length === 1;
  /* daily chart */
  const mx = Math.max(1, ...days.map((d) => d.sales)), best = days.reduce((a, d) => (d.sales > a.sales ? d : a), days[0]);
  const step = days.length > 16 ? Math.ceil(days.length / 10) : 1;
  const daily = single ? "" : `<div class="panel"><h3>Sales per day</h3><p class="backend" style="margin-top:-6px">Best day: ${nice(best.day)} with ${peso(Math.round(best.sales))}</p><div class="dbars">${days.map((d) => `<div class="${d === best && d.sales ? "hi" : ""}" title="${nice(d.day)}: ${peso(Math.round(d.sales))}, ${d.orders} orders">${days.length <= 10 && d.sales ? `<b>${peso(Math.round(d.sales))}</b>` : ""}<i style="height:${(d.sales / mx) * 88}%"></i></div>`).join("")}</div><div class="dlabels">${days.map((d, i) => `<span>${i % step === 0 ? nice(d.day).replace(/^\w+ /, "") : ""}</span>`).join("")}</div></div>`;
  /* peak hours: shop hours only */
  const o = Math.floor(UT.menu.shop.openMinutes / 60), c = Math.ceil(UT.menu.shop.closeMinutes / 60);
  const hrs = hours.map((h, i) => ({ ...h, i })).filter((h) => (h.i >= o && h.i < c) || h.n);
  const hmx = Math.max(1, ...hrs.map((h) => h.n)), peak = hrs.reduce((a, h) => (h.n > a.n ? h : a), { n: 0 });
  const hl = (i) => `${i % 12 || 12}${i < 12 ? "a" : "p"}`;
  const peakHtml = `<div class="panel"><h3>Busiest hours</h3><p class="backend" style="margin-top:-6px">${peak.n ? `Peak: ${hl(peak.i)}–${hl((peak.i + 1) % 24)} with ${peak.n} order${peak.n > 1 ? "s" : ""}. Have extra hands ready then.` : "No orders yet."}</p><div class="dbars" style="height:140px">${hrs.map((h) => `<div class="${h.i === peak.i && h.n ? "hi" : ""}" title="${hl(h.i)}: ${h.n} orders, ${peso(Math.round(h.s))}"><i style="height:${(h.n / hmx) * 90}%"></i></div>`).join("")}</div><div class="dlabels">${hrs.map((h) => `<span>${hl(h.i)}</span>`).join("")}</div></div>`;
  /* best sellers */
  const rows = Object.entries(items).map(([id, v]) => ({ id, ...v, n: (UT.byId[id] && UT.byId[id].n) || id })).sort((a, b) => b.r - a.r);
  const bestHtml = `<div class="panel"><h3>Best sellers</h3>${rows.length ? `<div class="scroll"><table class="dt"><thead><tr><th>Item</th><th class="n">Sold</th><th class="n">Revenue</th><th class="n">Share</th></tr></thead><tbody>${rows.slice(0, 12).map((r) => `<tr><td>${esc(r.n)}</td><td class="n">${r.q}</td><td class="n">${peso(Math.round(r.r))}</td><td class="n">${T.sales ? Math.round((r.r / (T.sales + T.discount)) * 100) : 0}%</td></tr>`).join("")}</tbody></table></div>${rows.length > 2 ? `<p class="backend">Slowest: ${rows.slice(-2).map((r) => esc(r.n)).join(", ")}. Consider a promo or bundle.</p>` : ""}` : '<p class="backend">No sales yet.</p>'}</div>`;
  /* payments & closing */
  const PL = { counter: "Counter (cash/card)", gcash: "GCash", maya: "Maya" };
  const payRows = Object.entries(pay).filter(([, v]) => v.n);
  const payHtml = `<div class="panel"><h3>${single ? "End-of-day closing" : "Payments"}</h3><div class="scroll"><table class="dt"><thead><tr><th>Method</th><th class="n">Orders</th><th class="n">Total</th><th class="n">Collected</th></tr></thead><tbody>${payRows.map(([k, v]) => `<tr><td>${PL[k] || esc(k)}</td><td class="n">${v.n}</td><td class="n">${peso(Math.round(v.s))}</td><td class="n">${peso(Math.round(v.paid))}</td></tr>`).join("") || '<tr><td colspan="4" class="backend">No orders.</td></tr>'}</tbody></table></div>
    ${(() => { const t = days.reduce((a, d) => (d.sp ? { n: a.n + d.sp.n, disc: a.disc + d.sp.disc } : a), { n: 0, disc: 0 }); return t.n ? `<p style="margin:10px 0 0">Senior citizen / PWD discounts: <strong>${peso(Math.round(t.disc))}</strong> on ${t.n} order${t.n === 1 ? "" : "s"}</p>` : ""; })()}
    ${single ? `<p style="margin:10px 0 0"><strong>Cash drawer should have:</strong> ${peso(Math.round(via.cash || 0))} in cash sales (plus your starting cash).</p><p class="backend" style="margin:4px 0 0">Collected by: cash ${peso(Math.round(via.cash || 0))} · card ${peso(Math.round(via.card || 0))} · QR Ph ${peso(Math.round(via.qrph || 0))} · GCash ${peso(Math.round(via.gcash || 0))} · Maya ${peso(Math.round(via.maya || 0))}</p>` : ""}
    ${T.unpaid ? `<p style="color:var(--red);font-weight:700">Not marked paid: ${peso(Math.round(T.unpaid))}. Check these before closing.</p>` : ""}
    <p class="backend">Dine-in ${mode.dine.n} orders (${peso(Math.round(mode.dine.s))}) · Take-out ${mode.takeout.n} orders (${peso(Math.round(mode.takeout.s))})${T.cancelled ? ` · ${T.cancelled} cancelled` : ""}${T.discount ? ` · Rewards given ${peso(T.discount)}` : ""}</p></div>`;
  /* expenses & customers */
  const ex = Object.entries(D.expenses.byCat).sort((a, b) => b[1] - a[1]), exm = Math.max(1, ...ex.map((e) => e[1]));
  const exHtml = `<div class="panel"><h3>Where the money went</h3>${ex.length ? ex.map(([k, v]) => `<div class="brow"><span>${esc(k)}</span><div><div class="b" style="width:${Math.max(4, (v / exm) * 100)}%"></div></div><span class="num">${peso(Math.round(v))}</span></div>`).join("") : '<p class="backend">No expenses recorded for these dates. Add them in the Expenses tab to see your profit.</p>'}<p class="backend">Profit here is sales minus recorded expenses for the same dates.</p></div>`;
  const tb = Object.entries(tables).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const custHtml = `<div class="panel"><h3>Customers & feedback</h3><p style="margin-top:0">${phones.size} customer${phones.size === 1 ? "" : "s"} left their number · <strong>${D.newCustomers}</strong> new</p>${tb.length ? `<p class="backend">Busiest tables: ${tb.map(([t, n]) => `Table ${esc(t)} (${n})`).join(", ")}</p>` : ""}${D.feedback.recent.length ? D.feedback.recent.slice(0, 6).map((f) => `<div class="rv"><span class="st">${"★".repeat(f.stars)}${"☆".repeat(5 - f.stars)}</span> <strong>${esc(f.name)}</strong> · #${esc(f.no)}${f.comment ? `<br>“${esc(f.comment)}”` : ""}</div>`).join("") : '<p class="backend">No ratings yet.</p>'}</div>`;

  $("#salesBody").innerHTML = `<div class="stats">${kpis.map(([l, v, c]) => `<div class="stat kpi"><small>${l}</small><b>${v}</b>${c}</div>`).join("")}</div>${daily}<div class="grid2">${peakHtml}${bestHtml}</div><div class="grid2">${payHtml}${exHtml}</div><div class="grid2">${custHtml}</div>`;
  DATA._rows = { days, items: rows };
}

/* ---------- monthly Excel download ---------- */
$("#csvBtn").onclick = async () => {
  const ym = await XL.pickMonth("Download sales", "One Excel file with the month's summary, each day, items sold and every order.");
  if (ym) XL.busy($("#csvBtn"), () => salesFile(ym));
};
const STATUS_L = { new: "New", prep: "Preparing", ready: "Ready", done: "Served / picked up", cancelled: "Cancelled" };
const VIA_L = { cash: "Cash", card: "Card", qrph: "QR Ph (terminal)", gcash: "GCash", maya: "Maya" };
async function salesFile(ym) {
  const from = ym + "-01", to = XL.monthEnd(ym);
  const [S, O] = await Promise.all([K.call(`admin/sales?from=${from}&to=${to}`), K.call(`admin/orders-range?from=${from}&to=${to}`)]);
  const days = S.days, m = (v) => ({ v: v || 0, m: true }), bm = (v) => ({ v: v || 0, m: true, b: true }), b = (v) => ({ v, b: true });
  const T = { orders: 0, sales: 0, cancelled: 0, discount: 0, unpaid: 0 }, SPT = { n: 0, disc: 0, vatEx: 0 }, via = {}, mode = { dine: { n: 0, s: 0 }, takeout: { n: 0, s: 0 } }, items = {};
  for (const d of days) {
    for (const k in T) T[k] += d[k] || 0;
    if (d.sp) { SPT.n += d.sp.n; SPT.disc += d.sp.disc; SPT.vatEx += d.sp.vatEx; }
    for (const [k, v] of Object.entries(d.via || {})) via[k] = (via[k] || 0) + v;
    for (const k of ["dine", "takeout"]) { mode[k].n += d.mode[k].n; mode[k].s += d.mode[k].s; }
    for (const [k, v] of Object.entries(d.items)) { const it = items[k] || (items[k] = { q: 0, r: 0 }); it.q += v.q; it.r += v.r; }
  }
  const title = `Uncle Tenders sales · ${XL.monthName(ym)}`;
  const summary = [
    [b(title)], [`${days.length ? days[0].day : from} to ${days.length ? days[days.length - 1].day : to}`], [],
    ["Orders", T.orders], ["Sales", bm(T.sales)], ["Average order", m(T.orders ? T.sales / T.orders : 0)], ["Stamp card rewards given", m(T.discount)], [`Senior citizen / PWD discounts (${SPT.n} order${SPT.n === 1 ? "" : "s"})`, m(SPT.disc)],
    ["Cancelled orders", T.cancelled], ["Not paid yet", m(T.unpaid)], [],
    [b("Money received")], ...["cash", "card", "qrph", "gcash", "maya"].map((k) => [VIA_L[k], m(via[k])]),
    ["Total received", bm(Object.values(via).reduce((a, v) => a + v, 0))], [],
    [b("Order type"), b("Orders"), b("Sales")], ["Dine-in", mode.dine.n, m(mode.dine.s)], ["Take-out", mode.takeout.n, m(mode.takeout.s)], [],
    ["Expenses this month", m(S.expenses.total)], [b("Estimated profit (sales minus expenses)"), bm(T.sales - S.expenses.total)], [],
    ["Customer ratings", S.feedback.count, S.feedback.count ? `${S.feedback.avg.toFixed(1)} stars average` : ""],
  ];
  const dname = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", timeZone: "UTC" });
  const daily = [["Date", "Day", "Orders", "Sales", "Cash", "Card", "QR Ph", "GCash", "Maya", "Not paid", "Rewards", "Senior/PWD", "Cancelled"].map(b),
    ...days.map((d) => [d.day, dname(d.day), d.orders, m(d.sales), m((d.via || {}).cash), m((d.via || {}).card), m((d.via || {}).qrph), m((d.via || {}).gcash), m((d.via || {}).maya), m(d.unpaid), m(d.discount), m((d.sp || {}).disc), d.cancelled]),
    [b("Total"), "", b(T.orders), bm(T.sales), bm(via.cash), bm(via.card), bm(via.qrph), bm(via.gcash), bm(via.maya), bm(T.unpaid), bm(T.discount), bm(SPT.disc), b(T.cancelled)]];
  const irows = Object.entries(items).map(([id, v]) => [(UT.byId[id] || {}).n || id, v.q, m(v.r)]).sort((x, y) => y[2].v - x[2].v);
  const itemSheet = [["Item", "Sold", "Sales"].map(b), ...irows, [b("Total"), b(irows.reduce((a, r) => a + r[1], 0)), bm(irows.reduce((a, r) => a + r[2].v, 0))]];
  const orders = [["Date", "Time", "Order #", "Customer", "Mobile", "Type", "Table", "Items", "Reward", "Senior/PWD discount", "Total", "Status", "Paid", "Paid by", "Cash received", "Change", "Reference / approval"].map(b),
    ...O.orders.map((o) => [UT.dayKey(o.at), UT.clock(o.at), String(o.no || ""), o.name || "", o.phone || "", o.mode === "dine" ? "Dine-in" : "Take-out", o.table || "",
      (o.lines || []).map((l) => `${l.qty}x ${l.n}${(l.o || []).length ? " (" + l.o.join(", ") + ")" : ""}`).join("; "),
      o.discount ? m(o.discount) : "", o.sp ? m(o.sp.disc) : "", m(o.total), o.expired ? "Cancelled (not paid in time)" : o.hold && o.status !== "cancelled" ? "Waiting for payment" : STATUS_L[o.status] || o.status, o.paid ? "Yes" : "No", o.paid ? VIA_L[o.paidVia] || (o.pay === "counter" ? "Cash" : VIA_L[o.pay] || "") : "",
      o.cashIn ? m(o.cashIn) : "", o.paidVia === "cash" && o.change ? m(o.change) : "", o.payNote || o.payRef || ""])];
  const spList = O.orders.filter((o) => o.sp && o.status !== "cancelled");
  const spSheet = [["Date", "Order #", "Type", "Name", "ID number", "People sharing", "Seniors / PWDs", "Order amount", "Their share", "VAT exempt", "20% discount", "Total discount", "Amount paid"].map(b),
    ...spList.map((o) => [UT.dayKey(o.at), String(o.no || ""), o.sp.type === "pwd" ? "PWD" : "Senior citizen", o.sp.name || "", o.sp.idNo, o.sp.diners, o.sp.count, m(o.sp.base), m(o.sp.share), m(o.sp.vatEx), m(o.sp.d20), m(o.sp.disc), m(o.total)]),
    [b("Total"), "", "", "", "", "", "", "", "", bm(spList.reduce((a, o) => a + o.sp.vatEx, 0)), bm(spList.reduce((a, o) => a + o.sp.d20, 0)), bm(spList.reduce((a, o) => a + o.sp.disc, 0)), ""]];
  await XL.download(`uncle-tenders-sales-${ym}.xlsx`, [
    { name: "Summary", widths: [40, 14, 22], rows: summary },
    { name: "Each day", widths: [12, 7, 9, 13, 13, 13, 13, 13, 13, 13, 12, 12, 10], rows: daily, freeze: 1 },
    { name: "Items sold", widths: [34, 9, 14], rows: itemSheet, freeze: 1 },
    { name: "Orders", widths: [12, 9, 8, 18, 14, 9, 7, 60, 10, 12, 12, 18, 6, 9, 13, 11, 22], rows: orders, freeze: 1 },
    { name: "Senior & PWD", widths: [12, 8, 14, 22, 16, 10, 10, 13, 12, 12, 13, 13, 13], rows: spSheet, freeze: 1 },
  ]);
}
})();
