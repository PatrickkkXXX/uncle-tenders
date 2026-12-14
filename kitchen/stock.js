/* Stock tab of the kitchen page: levels, restock / count / waste, usage settings, change log. */
(() => {
const { esc, api, clock } = UT;
const $ = (s) => document.querySelector(s);
let PASS = "", toast = () => {}, INV = null, LOG = [], GROUP = "All", timer = null;
const ORDER = ["Chicken", "Sauces", "Dips", "Sides", "Drinks", "Packaging"];
/* every item can be entered in any unit; it's converted to the unit the item is tracked in.
   Weight and liquid are converted as if 1 ml weighs 1 g (close enough for sauces and oil). */
const GE = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592, ml: 1, L: 1000, gal: 3785.41 };
const LBL = { g: "g (grams)", kg: "kg (kilos)", oz: "oz (ounces)", lb: "lb (pounds)", ml: "ml", L: "L (liters)", gal: "gallon", pcs: "pcs (pieces)", dozen: "dozen (12 pcs)" };
const VOL = { ml: 1, L: 1, gal: 1 };
const unitList = (base) => base === "pcs" ? [["pcs", 1], ["dozen", 12]] : Object.keys(GE).map((u) => [u, GE[u] / (GE[base] || 1)]);
const INPUT_UNITS = { g: unitList("g"), ml: unitList("ml"), oz: unitList("oz"), pcs: unitList("pcs") };
const unitOpts = (base) => (INPUT_UNITS[base] || INPUT_UNITS.pcs).map(([u]) => `<option value="${u}">${LBL[u] || u}</option>`).join("");
const mixNote = (base, u) => (base !== "pcs" && !!VOL[base] !== !!VOL[u] ? " (1 liter is counted as 1 kilo)" : "");
const lastUnit = { get: (id) => { try { return localStorage.getItem("ut-unit-" + id) || ""; } catch (e) { return ""; } }, set: (id, u) => { try { localStorage.setItem("ut-unit-" + id, u); } catch (e) {} } };
const UNIT_NAMES = { g: "grams (g)", oz: "ounces (oz)", ml: "millilitres (ml)", pcs: "pieces (pcs)" };

function fq(q, unit) {
  const n = Number(q) || 0, neg = n < 0 ? "−" : "", a = Math.abs(n);
  const trim = (x, d) => { let t = x.toFixed(d); if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, ""); return Number(t).toLocaleString("en-PH", { maximumFractionDigits: d }); };
  if (unit === "g") return neg + (a >= 1000 ? trim(a / 1000, a >= 10000 ? 1 : 2) + " kg" : trim(a, 0) + " g");
  if (unit === "ml") return neg + (a >= 1000 ? trim(a / 1000, 2) + " L" : trim(a, 0) + " ml");
  if (unit === "oz") return neg + trim(a, 1) + " oz";
  return neg + trim(a, 0) + " pcs";
}
const level = (it) => (it.tracked === false ? "new" : it.qty <= 0 ? "out" : it.qty <= it.low ? "low" : "ok");
const byIng = () => Object.fromEntries((INV ? INV.items : []).map((i) => [i.id, i]));

document.addEventListener("kitchen-ready", () => {
  PASS = window.KITCHEN.pass; toast = window.KITCHEN.toast;
  load(); timer = setInterval(load, 30000);
});
document.addEventListener("stock-changed", () => setTimeout(load, 600));
document.addEventListener("tab-stock", () => { if (PASS) load(); });
const showTab = (t) => window.KITCHEN.showTab(t);
$("#refreshStock").onclick = () => load(true);

async function load(say) {
  try { const r = await api("admin/stock", { pass: PASS }); INV = r.inv; LOG = r.log || []; render(); if (say) toast("Stock refreshed"); }
  catch (e) { if (say) toast("Could not load stock"); }
}

function render() {
  const items = INV.items, low = items.filter((i) => level(i) === "low"), out = items.filter((i) => level(i) === "out");
  const nWarn = low.length + out.length, badge = $("#lowBadge");
  badge.hidden = !nWarn; badge.textContent = nWarn;
  /* alert on the Orders tab */
  $("#lowAlert").innerHTML = nWarn ? `<div class="lowbar ${out.length ? "out" : ""}"><span>${out.length ? `<strong>Out of stock:</strong> ${out.map((i) => esc(i.name)).join(", ")}. ` : ""}${low.length ? `<strong>Running low:</strong> ${low.map((i) => `${esc(i.name)} (${fq(i.qty, i.unit)})`).join(", ")}` : ""}</span><button class="btn sm gold" data-goto-stock>Open stock</button></div>` : "";
  const g = $("#lowAlert").querySelector("[data-goto-stock]"); if (g) g.onclick = () => showTab("stock");

  $("#sampleNote").innerHTML = INV.sample ? `<div class="lowbar"><span><strong>These are sample amounts.</strong> Tap <em>Count</em> on each item and enter what you really have, and check "How much each order uses" below.</span></div>` : "";
  $("#stockStats").innerHTML = [["Items tracked", items.length], ["Running low", low.length], ["Out of stock", out.length]].map(([l, v]) => `<div class="stat"><small>${l}</small><b>${v}</b></div>`).join("");

  const groups = [...new Set(items.map((i) => i.group))].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99 || a.localeCompare(b));
  if (GROUP !== "All" && GROUP !== "Low" && !groups.includes(GROUP)) GROUP = "All";
  $("#grpChips").innerHTML = ["All", "Low", ...groups].map((x) => `<button class="chip" data-grp="${esc(x)}" aria-pressed="${x === GROUP}">${x === "Low" ? `Low or out (${nWarn})` : esc(x)}</button>`).join("");
  $("#grpChips").querySelectorAll("[data-grp]").forEach((b) => (b.onclick = () => { GROUP = b.dataset.grp; render(); }));

  const show = groups.filter((gr) => GROUP === "All" || GROUP === "Low" || GROUP === gr);
  $("#stockList").innerHTML = show.map((gr) => {
    const rows = items.filter((i) => i.group === gr && (GROUP !== "Low" || level(i) !== "ok"));
    if (!rows.length) return "";
    return `<div class="sgroup"><h3>${esc(gr)}<span class="backend">${rows.length} item${rows.length > 1 ? "s" : ""}</span></h3>${rows.map(row).join("")}</div>`;
  }).join("") || '<p class="backend">Nothing running low. Nice.</p>';

  $("#stockLog").innerHTML = LOG.length ? LOG.slice(0, 40).map((l) => { const it = byIng()[l.ing]; return `<div class="logrow"><span class="backend">${clock(l.at)}</span><span>${esc(it ? it.name : l.ing)} · <span class="backend">${esc(l.reason)}</span></span><span class="${l.delta < 0 ? "neg" : "pos"}">${l.delta > 0 ? "+" : ""}${fq(l.delta, it ? it.unit : "pcs")}</span></div>`; }).join("") : '<p class="backend">No changes yet.</p>';
  if ($("#usagePanel").open) renderUsage();
}
function row(it) {
  const lv = level(it), full = Math.max(it.full || 0, it.qty, it.low * 2, 1), pct = Math.max(0, Math.min(100, (it.qty / full) * 100));
  return `<div class="srow"><div class="nm"><strong>${esc(it.name)}</strong><small>Alert at ${fq(it.low, it.unit)}</small></div>
  <div><div class="meter ${lv}"><i style="width:${pct}%"></i></div><div class="amt"><b>${lv === "new" ? "Not counted yet" : fq(it.qty, it.unit) + " left"}</b><span class="chipst ${lv === "new" ? "low" : lv}">${{ ok: "OK", low: "Low", out: "Out", new: "Tap Count" }[lv]}</span><span>of ${fq(full, it.unit)}</span></div></div>
  <div class="sacts"><button class="btn" data-adj="add" data-id="${esc(it.id)}">Restock</button><button class="btn ghost" data-adj="set" data-id="${esc(it.id)}">Count</button><button class="btn ghost" data-adj="remove" data-id="${esc(it.id)}">Waste</button><button class="btn ghost" data-edit="${esc(it.id)}">Edit</button></div></div>`;
}
$("#stockList").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.adj) adjustDialog(b.dataset.id, b.dataset.adj);
  else if (b.dataset.edit) editDialog(b.dataset.edit);
});
$("#addItem").onclick = () => editDialog(null);

/* ---------- dialogs ---------- */
const M = $("#smodal"), BOX = $("#smbox");
const openM = () => { M.hidden = false; const f = BOX.querySelector("input"); if (f) f.focus(); };
const closeM = () => { M.hidden = true; };
M.addEventListener("click", (e) => { if (e.target === M || e.target.closest("[data-cancel]")) closeM(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !M.hidden) closeM(); });

function adjustDialog(id, mode) {
  const it = byIng()[id]; if (!it) return;
  const units = INPUT_UNITS[it.unit] || [["pcs", 1]];
  const draw = () => {
    BOX.innerHTML = `<h2>${esc(it.name)}</h2><p class="backend" style="margin:-6px 0 12px">Now: <strong>${fq(it.qty, it.unit)}</strong></p>
    <div class="seg" role="group">${[["add", "Restock (add)"], ["set", "Count (set exact)"], ["remove", "Waste (remove)"]].map(([k, t]) => `<button data-m="${k}" aria-pressed="${k === mode}">${t}</button>`).join("")}</div>
    <div class="f"><label for="adjAmt">${mode === "add" ? "How much did you add?" : mode === "set" ? "How much do you have right now?" : "How much was thrown away or used?"}</label><div class="inrow"><input id="adjAmt" type="text" inputmode="decimal" autocomplete="off" placeholder="0"><select id="adjUnit" aria-label="Unit">${unitOpts(it.unit)}</select></div><span class="err" id="adjErr">Enter a number</span></div>
    ${mode === "add" ? `<div class="f"><label for="adjCost">Cost (₱) <small class="backend">optional, saved as an expense</small></label><input id="adjCost" type="text" inputmode="decimal" placeholder="0"></div>` : ""}
    <div class="f"><label for="adjNote">Note <small class="backend">optional</small></label><input id="adjNote" type="text" maxlength="60" placeholder="${mode === "add" ? "Supplier, delivery" : mode === "remove" ? "Spoiled, spilled" : "Morning count"}"></div>
    <p class="backend" id="adjPrev"></p>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="adjSave">Save</button></div>`;
    const lu = lastUnit.get(it.id); $("#adjUnit").value = lu && units.some((u) => u[0] === lu) ? lu : it.unit === "g" && mode !== "remove" ? "kg" : it.unit;
    BOX.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { mode = b.dataset.m; draw(); }));
    const prev = () => { const v = parseFloat(($("#adjAmt").value || "").replace(",", ".")); const f = (units.find((u) => u[0] === $("#adjUnit").value) || [0, 1])[1]; if (!Number.isFinite(v)) { $("#adjPrev").textContent = ""; return null; } const amt = v * f, after = mode === "add" ? it.qty + amt : mode === "remove" ? it.qty - amt : amt, u = $("#adjUnit").value; $("#adjPrev").textContent = `${u !== it.unit ? `${v} ${u} = ${fq(amt, it.unit)}${mixNote(it.unit, u)}. ` : ""}After saving: ${fq(after, it.unit)}`; return amt; };
    $("#adjAmt").oninput = prev; $("#adjUnit").onchange = prev;
    $("#adjSave").onclick = async () => {
      const amt = prev(); $("#adjAmt").closest(".f").classList.toggle("bad", amt == null || amt < 0); if (amt == null || amt < 0) return;
      $("#adjSave").disabled = true; lastUnit.set(it.id, $("#adjUnit").value);
      try { const r = await api("admin/stock/adjust", { method: "POST", pass: PASS, body: { id, mode, amount: amt, note: $("#adjNote").value, cost: $("#adjCost") ? parseFloat(($("#adjCost").value || "").replace(/[,₱\s]/g, "")) || 0 : 0 } }); INV = r.inv; closeM(); toast("Stock saved"); load(); }
      catch (e) { $("#adjSave").disabled = false; toast("Could not save. Try again"); }
    };
    $("#adjAmt").onkeydown = (e) => { if (e.key === "Enter") $("#adjSave").click(); };
  };
  draw(); openM();
}

function editDialog(id) {
  const it = id ? byIng()[id] : null;
  const groups = [...new Set([...ORDER, ...INV.items.map((i) => i.group)])];
  const unit = it ? it.unit : "pcs";
  const disp = (q, u) => (u === "g" && q >= 1000 ? [q / 1000, "kg"] : u === "ml" && q >= 1000 ? [q / 1000, "L"] : [q, u]);
  const [lowV, lowU] = disp(it ? it.low : 0, unit), [fullV, fullU] = disp(it ? it.full || 0 : 0, unit);
  BOX.innerHTML = `<h2>${it ? "Edit " + esc(it.name) : "Add stock item"}</h2>
  <div class="f"><label for="eName">Name</label><input id="eName" type="text" maxlength="50" value="${esc(it ? it.name : "")}" placeholder="e.g. Paper napkins"><span class="err">Add a name</span></div>
  <div class="f"><label for="eGroup">Group</label><select id="eGroup">${groups.map((gr) => `<option ${it && it.group === gr ? "selected" : ""}>${esc(gr)}</option>`).join("")}<option value="__new">New group…</option></select><input id="eGroupNew" type="text" maxlength="30" placeholder="Group name" hidden style="margin-top:6px"></div>
  <div class="f"><label for="eUnit">Measured in</label><select id="eUnit" ${it ? "disabled" : ""}>${Object.entries(UNIT_NAMES).map(([u, n]) => `<option value="${u}" ${u === unit ? "selected" : ""}>${n}</option>`).join("")}</select>${it ? '<small class="backend">To change the unit, add a new item.</small>' : ""}</div>
  ${it ? "" : `<div class="f"><label for="eQty">How much do you have now?</label><div class="inrow"><input id="eQty" type="text" inputmode="decimal" placeholder="0"><select id="eQtyU"></select></div></div>`}
  <div class="f"><label for="eLow">Warn me when it drops to</label><div class="inrow"><input id="eLow" type="text" inputmode="decimal" value="${lowV || ""}"><select id="eLowU"></select></div></div>
  <div class="f"><label for="eFull">Full stock level <small class="backend">for the bar</small></label><div class="inrow"><input id="eFull" type="text" inputmode="decimal" value="${fullV || ""}"><select id="eFullU"></select></div></div>
  <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">${it ? '<button class="btn ghost" id="eDel" style="color:var(--red)">Delete item</button>' : "<span></span>"}<div style="display:flex;gap:8px"><button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="eSave">Save</button></div></div>`;
  const fillU = () => { const u = $("#eUnit").value, opts = unitOpts(u); ["#eQtyU", "#eLowU", "#eFullU"].forEach((s) => { const el = $(s); if (el) { el.innerHTML = opts; el.value = u; } }); };
  fillU(); $("#eUnit").onchange = fillU;
  if (it) { $("#eLowU").value = lowU; $("#eFullU").value = fullU; }
  $("#eGroup").onchange = (e) => { $("#eGroupNew").hidden = e.target.value !== "__new"; };
  const val = (inp, sel) => { const u = $("#eUnit").value, v = parseFloat(($(inp).value || "0").replace(",", ".")) || 0, f = ((INPUT_UNITS[u] || []).find((x) => x[0] === $(sel).value) || [0, 1])[1]; return v * f; };
  $("#eSave").onclick = async () => {
    const name = $("#eName").value.trim(); $("#eName").closest(".f").classList.toggle("bad", !name); if (!name) return;
    const group = $("#eGroup").value === "__new" ? $("#eGroupNew").value.trim() || "Other" : $("#eGroup").value;
    const body = { id: it ? it.id : undefined, name, group, unit: $("#eUnit").value, low: val("#eLow", "#eLowU"), full: val("#eFull", "#eFullU") };
    if (!it) body.qty = val("#eQty", "#eQtyU");
    $("#eSave").disabled = true;
    try { const r = await api("admin/stock/item", { method: "PUT", pass: PASS, body }); INV = r.inv; closeM(); render(); toast("Saved"); } catch (e) { $("#eSave").disabled = false; toast("Could not save"); }
  };
  const del = $("#eDel");
  if (del) del.onclick = async () => {
    if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Tap again to delete"; return; }
    try { const r = await api(`admin/stock/item/${encodeURIComponent(it.id)}`, { method: "DELETE", pass: PASS }); INV = r.inv; closeM(); render(); toast("Item deleted"); } catch (e) { toast("Could not delete"); }
  };
  openM();
}

/* ---------- usage settings ---------- */
let UREC = null, USEL = "R1";
$("#usagePanel").addEventListener("toggle", () => { if ($("#usagePanel").open) { UREC = null; renderUsage(); } });
function renderUsage() {
  if (!INV) return;
  if (!UREC) UREC = structuredClone({ recipes: INV.recipes, perPiece: INV.perPiece, flavors: INV.flavors, dips: INV.dips, dipCup: INV.dipCup, takeoutOrder: INV.takeoutOrder });
  const ing = INV.items, menu = UT.menu.items, I = byIng();
  const sel = (v, extra = "") => `<select ${extra}>${ing.map((i) => `<option value="${esc(i.id)}" ${i.id === v ? "selected" : ""}>${esc(i.name)}</option>`).join("")}</select>`;
  const rows = (arr, path) => (arr || []).map((x, i) => `<div class="urow">${sel(x.ing, `data-p="${path}" data-i="${i}" data-k="ing"`)}<div class="inrow" style="grid-template-columns:1fr auto;align-items:center"><input type="text" inputmode="decimal" value="${x.amt}" data-p="${path}" data-i="${i}" data-k="amt"><span class="backend">${esc((I[x.ing] || {}).unit || "")}</span></div><button class="x" data-del="${path}" data-i="${i}" aria-label="Remove">×</button></div>`).join("") + `<button class="linkb" data-addrow="${path}">+ Add ingredient</button>`;
  const r = UREC.recipes[USEL] || (UREC.recipes[USEL] = { all: [], takeout: [] });
  $("#usageBody").innerHTML = `
  <p class="backend" style="margin-top:0">These amounts are taken out of stock for each order. Change them to match your real portions, then tap Save.</p>
  <h4>Every piece of chicken uses</h4>${rows(UREC.perPiece, "perPiece")}
  <h4 style="margin-top:16px">Sauce per piece of chicken</h4>
  <p class="backend" style="margin:-4px 0 6px">Pick which stock item each flavor uses and how much. Tap × to stop taking it from stock.</p>
  ${namedRows(UREC.flavors, "fl", menuFlavors, "flavor")}
  <h4 style="margin-top:16px">Each dip cup holds</h4>
  ${namedRows(UREC.dips, "dip", menuDips, "dip")}
  <div class="f" style="margin-top:8px"><label>Each dip also uses one</label>${sel(UREC.dipCup, 'id="uDipCup"')}</div>
  <h4 style="margin-top:16px">Every take-out order also uses</h4>${rows(UREC.takeoutOrder, "takeoutOrder")}
  <h4 style="margin-top:16px">Per menu item</h4>
  <div class="f"><select id="uItem">${menu.map((m) => `<option value="${m.id}" ${m.id === USEL ? "selected" : ""}>${esc(/^[RCB]\d$/.test(m.id) ? m.id + " " : "")}${esc(m.n)}</option>`).join("")}</select></div>
  <p class="backend" style="margin:0 0 4px">Always uses${byIdMenu(USEL).pcs ? ` (on top of ${byIdMenu(USEL).pcs} pcs of chicken, the sauce and dips above)` : ""}:</p>${rows(r.all, "r.all")}
  <p class="backend" style="margin:12px 0 4px">Extra for take-out:</p>${rows(r.takeout, "r.takeout")}
  <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn ghost" id="uReset">Undo changes</button><button class="btn" id="uSave">Save usage</button></div>`;
}
const byIdMenu = (id) => UT.byId[id] || {};
const menuFlavors = () => (UT.menu.flavors || []).filter((f) => f !== "Original");
const menuDips = () => [...new Set([...(UT.menu.dips || []).map((d) => (Array.isArray(d) ? d[0] : d)), ...UT.menu.items.flatMap((i) => i.dipList || [])])]; /* includes item-only dips like the churros' Chocolate and Caramel */
/* one row per flavor or dip: name, which stock item, amount, remove; then "add" for menu names not in the list */
function namedRows(map, kind, onMenu, word) {
  const I = byIng(), list = onMenu();
  /* if the stock item it used was deleted, say so instead of showing the first item in the list */
  const sel = (v, extra) => `<select ${extra}>${I[v] ? "" : '<option value="" selected>Choose a stock item…</option>'}${INV.items.map((i) => `<option value="${esc(i.id)}" ${i.id === v ? "selected" : ""}>${esc(i.name)}</option>`).join("")}</select>`;
  const head = `<div class="urow nrow nhead"><span>${word === "flavor" ? "Flavor" : "Dip"}</span><span>Stock item it uses</span><span>${word === "flavor" ? "Per piece" : "Per cup"}</span><span></span></div>`;
  const rows = Object.entries(map).map(([n, v]) => `<div class="urow nrow"><span class="nname">${esc(n)}${list.includes(n) ? "" : ' <span class="chipst out">not on the menu</span>'}${I[v.ing] ? "" : ' <span class="chipst low">no stock item</span>'}</span>
    ${sel(v.ing, `data-${kind}ing="${esc(n)}" aria-label="Stock item for ${esc(n)}"`)}
    <div class="inrow" style="grid-template-columns:1fr auto;align-items:center"><input type="text" inputmode="decimal" value="${v.amt}" data-${kind}="${esc(n)}" aria-label="Amount for ${esc(n)}"><span class="backend">${esc((I[v.ing] || {}).unit || "—")}</span></div>
    <button class="x" data-${kind}del="${esc(n)}" aria-label="Remove ${esc(n)}">×</button></div>`).join("");
  const broken = Object.values(map).filter((v) => !I[v.ing]).length;
  const tip = broken ? `<p class="lowbar nwarn"><span>${broken} ${word}${broken === 1 ? "" : "s"} point${broken === 1 ? "s" : ""} at a stock item that was deleted, so nothing is taken from stock for ${broken === 1 ? "it" : "them"}. Pick a stock item, or tap × if you don't track ${word === "flavor" ? "sauces" : "dips"}. To track them, first add the ${word === "flavor" ? "sauces" : "dips"} with <b>Add stock item</b>.</span></p>` : "";
  const body = rows ? tip + head + rows : `<p class="backend">No ${word}s are taken from stock.</p>`;
  const missing = list.filter((n) => !map[n]);
  return body + (missing.length ? `<div class="nadd"><select data-${kind}addsel aria-label="Add a ${word}">${missing.map((n) => `<option>${esc(n)}</option>`).join("")}</select><button class="linkb" data-${kind}add>+ Add ${word}</button></div>` : "");
}
const guessItem = (prefix, n) => { const id = prefix + n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); return (INV.items.find((i) => i.id === id) || INV.items.find((i) => i.group === (prefix === "sauce-" ? "Sauces" : "Dips")) || INV.items[0]).id; };
const arrFor = (p) => (p === "perPiece" ? UREC.perPiece : p === "takeoutOrder" ? UREC.takeoutOrder : p === "r.all" ? UREC.recipes[USEL].all : UREC.recipes[USEL].takeout);
$("#usageBody").addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "uItem") { USEL = t.value; renderUsage(); return; }
  if (t.id === "uDipCup") { UREC.dipCup = t.value; return; }
  if (t.dataset.p) { const a = arrFor(t.dataset.p)[+t.dataset.i]; if (t.dataset.k === "ing") { a.ing = t.value; renderUsage(); } else a.amt = parseFloat(t.value.replace(",", ".")) || 0; }
  else if (t.dataset.fl) UREC.flavors[t.dataset.fl].amt = parseFloat(t.value.replace(",", ".")) || 0;
  else if (t.dataset.dip) UREC.dips[t.dataset.dip].amt = parseFloat(t.value.replace(",", ".")) || 0;
  else if (t.dataset.fling) { UREC.flavors[t.dataset.fling].ing = t.value; renderUsage(); }
  else if (t.dataset.diping) { UREC.dips[t.dataset.diping].ing = t.value; renderUsage(); }
});
$("#usageBody").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.addrow) { arrFor(b.dataset.addrow).push({ ing: INV.items[0].id, amt: 1 }); renderUsage(); }
  else if (b.dataset.del) { arrFor(b.dataset.del).splice(+b.dataset.i, 1); renderUsage(); }
  else if (b.dataset.fldel !== undefined) { delete UREC.flavors[b.dataset.fldel]; renderUsage(); toast("Removed. Tap Save usage to keep it."); }
  else if (b.dataset.dipdel !== undefined) { delete UREC.dips[b.dataset.dipdel]; renderUsage(); toast("Removed. Tap Save usage to keep it."); }
  else if (b.dataset.fladd !== undefined) { const n = $("#usageBody [data-fladdsel]").value; if (n) UREC.flavors[n] = { ing: guessItem("sauce-", n), amt: 0.25 }; renderUsage(); }
  else if (b.dataset.dipadd !== undefined) { const n = $("#usageBody [data-dipaddsel]").value; if (n) UREC.dips[n] = { ing: guessItem("dip-", n), amt: 1 }; renderUsage(); }
  else if (b.id === "uReset") { UREC = null; renderUsage(); }
  else if (b.id === "uSave") {
    document.activeElement && document.activeElement.blur();
    b.disabled = true;
    try { const r = await api("admin/stock/usage", { method: "PUT", pass: PASS, body: UREC }); INV = r.inv; UREC = null; render(); renderUsage(); toast("Usage saved"); }
    catch (err) { b.disabled = false; toast("Could not save"); }
  }
});
/* ---------- monthly Excel download ---------- */
$("#stockDl").onclick = async () => {
  const ym = await XL.pickMonth("Download stock", "Each item's start and end amount, restocks, what orders used, waste, and every stock change in the month.");
  if (ym) XL.busy($("#stockDl"), () => stockFile(ym));
};
async function stockFile(ym) {
  const D = await window.KITCHEN.call(`admin/stock-month?m=${ym}`);
  const b = (v) => ({ v, b: true }), m = (v) => ({ v: v || 0, m: true });
  /* show grams as kg and ml as litres in the spreadsheet */
  const conv = (unit) => (unit === "g" ? ["kg", 1000] : unit === "ml" ? ["L", 1000] : [unit, 1]);
  const num = (q, unit) => Math.round((q / conv(unit)[1]) * 1000) / 1000;
  const kind = (r) => (/^Restock/.test(r) ? "restock" : /^Count/.test(r) ? "count" : /^Waste/.test(r) ? "waste" : /^(Order|Cancelled) #/.test(r) ? "orders" : "other");
  const items = [...D.inv.items], known = new Set(items.map((i) => i.id));
  for (const e of D.log) if (!known.has(e.ing)) { known.add(e.ing); items.push({ id: e.ing, name: e.ing + " (removed)", group: "Other", unit: "pcs", qty: 0, low: 0, gone: true }); }
  const costBy = {}; for (const e of D.restockCosts || []) { const n = e.desc.replace(/^Restock: /, ""); costBy[n] = (costBy[n] || 0) + e.amt; }
  const grp = (g) => { const i = ORDER.indexOf(g); return i < 0 ? 99 : i; };
  items.sort((a, c) => grp(a.group) - grp(c.group) || a.name.localeCompare(c.name));
  const rows = [["Item", "Group", "Unit", "Start of month", "Restocked", "Used by orders", "Waste / used", "Count corrections", D.current ? "Now" : "End of month", "Low level", "Status now", "Restock cost"].map(b)];
  for (const it of items) {
    const mine = D.log.filter((e) => e.ing === it.id), sum = { restock: 0, count: 0, waste: 0, orders: 0, other: 0 };
    mine.forEach((e) => (sum[kind(e.reason)] += e.delta));
    const end = it.gone ? 0 : it.qty - (D.after[it.id] || 0), start = end - mine.reduce((a, e) => a + e.delta, 0);
    const u = it.unit, st = it.gone ? "" : it.tracked === false ? "Not counted yet" : it.qty <= 0 ? "Out" : it.qty <= it.low ? "Low" : "OK";
    rows.push([it.name, it.group || "", conv(u)[0], num(start, u), num(sum.restock, u), num(-sum.orders, u), num(-sum.waste, u), num(sum.count + sum.other, u), num(end, u), num(it.low || 0, u), st, costBy[it.name] ? m(costBy[it.name]) : ""]);
  }
  rows.push([], ["Start and end amounts are worked out from the stock changes saved since the monthly download was added."], ["Used by orders is what was taken when orders were started, minus what came back from cancelled orders."]);
  const moves = [["Date", "Time", "Item", "Change", "Unit", "Reason"].map(b), ...[...D.log].sort((a, c) => a.at - c.at).map((e) => { const it = items.find((x) => x.id === e.ing) || { name: e.ing, unit: "pcs" }; return [UT.dayKey(e.at), UT.clock(e.at), it.name, num(e.delta, it.unit), conv(it.unit)[0], e.reason]; })];
  if (moves.length === 1) moves.push(["No stock changes saved for this month."]);
  await XL.download(`uncle-tenders-stock-${ym}.xlsx`, [
    { name: "Stock " + XL.monthName(ym), widths: [26, 12, 6, 14, 11, 14, 13, 16, 13, 10, 15, 13], rows, freeze: 1 },
    { name: "All changes", widths: [12, 9, 26, 10, 6, 30], rows: moves, freeze: 1 },
  ]);
}
})();
