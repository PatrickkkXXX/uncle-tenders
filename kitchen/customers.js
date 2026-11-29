/* Customers tab: regulars, first-timers, lapsed customers, stamp cards. */
(() => {
const { esc, peso } = UT;
const $ = (s) => document.querySelector(s);
let K = null, LIST = [], RW = null, SEG = "all", Q = "", SORT = "last";
const DAY = 864e5;
document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; if (!$("#custView").hidden) load(); });
document.addEventListener("tab-customers", () => { if (K) load(); });
async function load() { try { const r = await K.call("admin/customers"); LIST = r.customers || []; RW = r.rewards; render(); } catch (e) { $("#custBody").innerHTML = '<p class="backend">Could not load customers.</p>'; } }

function seg(c) {
  const now = Date.now(), since = (now - c.last) / DAY;
  if (since > 30) return "lapsed";
  if (c.orders >= 4) return "regular";
  if (c.orders <= 1) return "new";
  return "returning";
}
const SEGS = { all: "All", regular: "Regulars", new: "First-timers", returning: "Coming back", lapsed: "Lapsed (30+ days)", rewards: "Reward ready" };
const TAG = { regular: ["reg", "Regular"], new: ["new", "First-timer"], returning: ["reg", "Coming back"], lapsed: ["lap", "Lapsed"] };
const ago = (t) => { const d = Math.floor((Date.now() - t) / DAY); return d < 1 ? "today" : d === 1 ? "yesterday" : d < 30 ? d + " days ago" : Math.floor(d / 30) + " mo ago"; };
const fav = (c) => { const e = Object.entries(c.items || {}).sort((a, b) => b[1] - a[1])[0]; return e && e[1] > 0 ? (UT.byId[e[0]] ? UT.byId[e[0]].n : e[0]) : "–"; };

function render() {
  const all = LIST.filter((c) => c.orders > 0 || c.rewards > 0);
  const count = (k) => all.filter((c) => (k === "rewards" ? c.rewards > 0 : seg(c) === k)).length;
  const spent = all.reduce((a, c) => a + c.spent, 0);
  let rows = all.filter((c) => SEG === "all" || (SEG === "rewards" ? c.rewards > 0 : seg(c) === SEG));
  if (Q) { const q = Q.toLowerCase(); rows = rows.filter((c) => (c.name || "").toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, "") || "~")); }
  rows.sort((a, b) => (SORT === "spent" ? b.spent - a.spent : SORT === "orders" ? b.orders - a.orders : b.last - a.last));
  const needed = (RW && RW.needed) || 10;
  $("#custBody").innerHTML = `
  <div class="stats">${[["Customers", all.length], ["Regulars", count("regular")], ["First-timers", count("new")], ["Lapsed", count("lapsed")], ["Reward ready", count("rewards")], ["Avg. spent each", peso(all.length ? Math.round(spent / all.length) : 0)]].map(([l, v]) => `<div class="stat"><small>${l}</small><b>${v}</b></div>`).join("")}</div>
  ${count("lapsed") ? `<div class="lowbar"><span><strong>${count("lapsed")} customer${count("lapsed") > 1 ? "s haven't" : " hasn't"} ordered in 30+ days.</strong> Copy their numbers and send a promo to bring them back.</span><button class="btn sm gold" data-copyseg="lapsed">Copy lapsed numbers</button></div>` : ""}
  <div class="panel">
    <div class="seg2">${Object.entries(SEGS).map(([k, l]) => `<button class="chip" data-seg="${k}" aria-pressed="${k === SEG}">${l}${k === "all" ? "" : ` (${count(k)})`}</button>`).join("")}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><input id="cq" type="search" placeholder="Search name or number" value="${esc(Q)}" style="flex:1 1 220px"><select id="csort" style="width:auto"><option value="last" ${SORT === "last" ? "selected" : ""}>Last visit</option><option value="orders" ${SORT === "orders" ? "selected" : ""}>Most orders</option><option value="spent" ${SORT === "spent" ? "selected" : ""}>Most spent</option></select><button class="btn ghost" data-copyseg="${SEG}">Copy numbers (${rows.length})</button></div>
    ${rows.length ? `<div class="scroll"><table class="dt"><thead><tr><th>Customer</th><th>Type</th><th class="n">Orders</th><th class="n">Spent</th><th>Last visit</th><th>Favorite</th><th>Stamps</th></tr></thead><tbody>${rows.slice(0, 300).map((c) => { const t = TAG[seg(c)]; return `<tr><td><strong>${esc(c.name || "–")}</strong><br><a href="tel:${esc(c.phone)}" style="color:var(--red)">${esc(c.phone)}</a></td><td><span class="tagc ${t[0]}">${t[1]}</span>${c.rewards ? ` <span class="tagc rw">${c.rewards} reward${c.rewards > 1 ? "s" : ""}</span>` : ""}</td><td class="n">${c.orders}</td><td class="n">${peso(Math.round(c.spent))}</td><td>${ago(c.last)}</td><td>${esc(fav(c))}</td><td><span class="cstamps">${Array.from({ length: needed }, (_, i) => `<i class="${i < c.stamps ? "on" : ""}"></i>`).join("")}</span> ${c.stamps}/${needed}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="backend">${all.length ? "No customers match." : "No customers yet. They appear here after ordering with a mobile number."}</p>`}
  </div>
  <p class="backend">Regulars: 4+ orders and seen in the last 30 days. First-timers: 1 order. Lapsed: no order in 30+ days. Only text customers who are happy to hear from you.</p>`;
  $("#custBody").querySelectorAll("[data-seg]").forEach((b) => (b.onclick = () => { SEG = b.dataset.seg; render(); }));
  const cq = $("#cq"); cq.oninput = () => { Q = cq.value; const pos = cq.selectionStart; render(); const n = $("#cq"); n.focus(); n.setSelectionRange(pos, pos); };
  $("#csort").onchange = (e) => { SORT = e.target.value; render(); };
  $("#custBody").querySelectorAll("[data-copyseg]").forEach((b) => (b.onclick = () => {
    const k = b.dataset.copyseg, nums = all.filter((c) => k === "all" || (k === "rewards" ? c.rewards > 0 : seg(c) === k)).map((c) => c.phone);
    navigator.clipboard.writeText(nums.join(", ")).then(() => K.toast(`${nums.length} number${nums.length === 1 ? "" : "s"} copied`), () => K.toast("Could not copy"));
  }));
}
})();
