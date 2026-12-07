/* Menu tab: edit items, prices, flavors, dips, categories and shop details. Saved to the server in one go. */
(() => {
const { esc, peso, pic } = UT;
const $ = (s) => document.querySelector(s);
let K = null, ORIG = null, W = null;
const KINDS = [["meal", "Plate with rice"], ["box", "Takeout box"], ["big", "Big party box"], ["fries", "Fries cup"], ["churros", "Churros"], ["mac", "Baked mac tray"], ["rice", "Rice bowl"], ["bottle", "Drink bottle"]];
const dirty = () => JSON.stringify(W) !== JSON.stringify(ORIG);
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (v) => { const [h, m] = (v || "0:0").split(":").map(Number); return h * 60 + m; };
document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; if (!$("#menuView").hidden) load(); });
document.addEventListener("tab-menu", () => { if (K && !dirty()) load(); });
addEventListener("beforeunload", (e) => { if (W && dirty()) { e.preventDefault(); e.returnValue = ""; } });

async function load() {
  try { const r = await fetch("/api/menu", { cache: "no-store" }); ORIG = await r.json(); W = structuredClone(ORIG); render(); }
  catch (e) { $("#menuBody").innerHTML = '<p class="backend">Could not load the menu.</p>'; }
}
function changed() { $("#menuSave").hidden = !dirty(); }

function render() {
  const cats = W.categories;
  $("#menuBody").innerHTML = `
  <div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><h3 style="margin:0">Items</h3><button class="btn" id="mAdd">Add item</button></div>
    <p class="backend">Change a price right here, or tap Edit for everything else. Hidden items stay in your records but customers can't order them.</p>
    ${cats.map(([cid, cn]) => { const its = W.items.filter((i) => i.c === cid); return `<h4 style="margin:16px 0 4px">${esc(cn)} <span class="backend">(${its.length})</span></h4>${its.map((it) => { const ix = W.items.indexOf(it); return `<div class="mi ${it.hidden ? "hid" : ""}"><div class="th">${pic(it, {})}</div><div><strong>${esc(it.id)} · ${esc(it.n)}</strong>${it.hidden ? ' <span class="chipst low">Hidden</span>' : ""}<br><span class="backend">${esc(it.d || "")}</span></div><label class="inrow" style="grid-template-columns:auto 1fr;align-items:center;gap:4px">₱<input type="text" inputmode="numeric" data-price="${ix}" value="${it.p}" aria-label="Price of ${esc(it.n)}"></label><div class="acts2" style="display:flex;gap:6px"><button class="btn sm ghost" data-edit="${ix}">Edit</button><button class="btn sm ghost" data-hide="${ix}">${it.hidden ? "Show" : "Hide"}</button></div></div>`; }).join("") || '<p class="backend">No items in this category.</p>'}`; }).join("")}
  </div>
  <div class="grid2">
    <div class="panel"><h3>Flavors</h3><p class="backend" style="margin-top:-6px">Customers pick from these for chicken items. New flavors get a sauce in the Stock tab automatically.</p>
      <p class="backend" style="margin:0 0 8px">Tap <b>HF</b> or <b>SF</b> to put a flavor in House favorites or Signature. Items set to one group only offer those flavors.</p>
      <div class="flchips">${W.flavors.map((f, i) => { const g = (W.flavorGroup || {})[f] || ""; return `<span>${esc(f)}<button class="fg ${g}" data-fg="${i}" title="Group: ${g === "hf" ? "House favorites" : g === "sf" ? "Signature" : "none"}">${g ? g.toUpperCase() : "–"}</button><button data-delfl="${i}" aria-label="Remove ${esc(f)}">×</button></span>`; }).join("")}</div>
      <div class="addrow"><input id="newFl" type="text" maxlength="30" placeholder="New flavor, e.g. Spicy Korean"><select id="newFlG" aria-label="Group"><option value="hf">House favorites</option><option value="sf">Signature</option><option value="">No group</option></select><button class="btn sm" id="addFl">Add flavor</button></div></div>
    <div class="panel"><h3>Dips</h3><p class="backend" style="margin-top:-6px">The color is only for the little dot on the menu.</p>
      ${W.dips.map(([n, c], i) => `<div class="drow"><input type="text" maxlength="30" value="${esc(n)}" data-dipn="${i}" aria-label="Dip name"><input type="color" value="${esc(c)}" data-dipc="${i}" aria-label="Dip color"><button class="x" data-deldip="${i}" aria-label="Remove dip">×</button></div>`).join("")}
      <div class="addrow" style="margin-top:8px"><input id="newDip" type="text" maxlength="30" placeholder="New dip, e.g. Sriracha Mayo"><button class="btn sm" id="addDip">Add dip</button></div></div>
  </div>
  <div class="panel"><h3>Categories</h3><p class="backend" style="margin-top:-6px">The sections of the menu, in this order. The Tagalog names show when a customer switches to Tagalog.</p>
    <div class="crow backend" style="border:0"><span>Name</span><span>Short description</span><span>Tagalog name</span><span>Tagalog description</span><span></span></div>
    ${cats.map((c, i) => `<div class="crow"><input type="text" maxlength="30" value="${esc(c[1])}" data-cat="${i}" data-k="1"><input type="text" maxlength="80" value="${esc(c[2] || "")}" data-cat="${i}" data-k="2"><input type="text" maxlength="30" value="${esc(c[3] || "")}" data-cat="${i}" data-k="3"><input type="text" maxlength="80" value="${esc(c[4] || "")}" data-cat="${i}" data-k="4"><span style="display:flex;gap:4px"><button class="x" data-cup="${i}" aria-label="Move up" ${i ? "" : "disabled"}>↑</button><button class="x" data-cdel="${i}" aria-label="Remove category">×</button></span></div>`).join("")}
    <div class="addrow" style="margin-top:8px"><input id="newCat" type="text" maxlength="30" placeholder="New category, e.g. Desserts"><button class="btn sm" id="addCat">Add category</button></div></div>
  <div class="panel"><h3>Shop details</h3>
    <div class="formgrid">
      <div class="f"><label for="sOpen">Opens at</label><input id="sOpen" type="time" value="${hhmm(W.shop.openMinutes)}"></div>
      <div class="f"><label for="sClose">Closes at</label><input id="sClose" type="time" value="${hhmm(W.shop.closeMinutes)}"></div>
      <div class="f"><label for="gNum">GCash number</label><input id="gNum" type="text" value="${esc(W.shop.pay.gcash.number)}"></div>
      <div class="f"><label for="gName">GCash account name</label><input id="gName" type="text" value="${esc(W.shop.pay.gcash.name)}"></div>
      <div class="f"><label for="mNum">Maya number</label><input id="mNum" type="text" value="${esc(W.shop.pay.maya.number)}"></div>
      <div class="f"><label for="mName">Maya account name</label><input id="mName" type="text" value="${esc(W.shop.pay.maya.name)}"></div>
      <div class="f" style="grid-column:1/-1"><label for="fbUrl">Facebook page link</label><input id="fbUrl" type="text" value="${esc(W.shop.facebook)}"></div>
      <div class="f" style="grid-column:1/-1"><label for="shAddr">Shop address</label><input id="shAddr" type="text" value="${esc(W.shop.address || "")}"></div>
      <div class="f" style="grid-column:1/-1"><label for="shPin">Exact map pin <small class="backend">optional. In Google Maps, press and hold on your shop, copy the numbers (like 17.36613, 120.47824) or the link, and paste here</small></label><input id="shPin" type="text" placeholder="17.36613, 120.47824" value="${esc(W.shop.pin || "")}"></div>
      <div class="f" style="grid-column:1/-1"><label for="igUser">Instagram username</label><input id="igUser" type="text" placeholder="uncle.tenders" value="${esc(W.shop.instagram || "")}"></div>
    </div></div>`;
  changed();
}

/* inline edits */
$("#menuBody").addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.price) W.items[+t.dataset.price].p = Math.max(0, parseInt(t.value.replace(/\D/g, "")) || 0);
  else if (t.dataset.dipn) { const i = +t.dataset.dipn, old = W.dips[i][0], nw = t.value; W.dips[i][0] = nw; W.items.forEach((it) => { if (it.dipList) it.dipList = it.dipList.map((d) => (d === old ? nw : d)); }); }
  else if (t.dataset.dipc) W.dips[+t.dataset.dipc][1] = t.value;
  else if (t.dataset.cat) W.categories[+t.dataset.cat][+t.dataset.k] = t.value;
  else if (t.id === "sOpen") W.shop.openMinutes = mins(t.value);
  else if (t.id === "sClose") W.shop.closeMinutes = mins(t.value) || 1440;
  else if (t.id === "gNum") W.shop.pay.gcash.number = t.value;
  else if (t.id === "gName") W.shop.pay.gcash.name = t.value;
  else if (t.id === "mNum") W.shop.pay.maya.number = t.value;
  else if (t.id === "mName") W.shop.pay.maya.name = t.value;
  else if (t.id === "fbUrl") W.shop.facebook = t.value.trim();
  else if (t.id === "shAddr") W.shop.address = t.value.trim();
  else if (t.id === "shPin") { const v = t.value.trim(), mm = v.match(/(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})/); W.shop.pin = mm ? `${mm[1]},${mm[2]}` : ""; }
  else if (t.id === "igUser") W.shop.instagram = t.value.trim().replace(/^@/, "");
  else return;
  changed();
});
$("#menuBody").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "mAdd") return itemDialog(null);
  if (b.dataset.edit) return itemDialog(+b.dataset.edit);
  if (b.dataset.hide) { const it = W.items[+b.dataset.hide]; it.hidden = !it.hidden; if (!it.hidden) delete it.hidden; }
  else if (b.dataset.delfl) { const f = W.flavors[+b.dataset.delfl]; if (W.flavors.length <= 1) return K.toast("Keep at least one flavor"); W.flavors.splice(+b.dataset.delfl, 1); W.items.forEach((it) => { if (it.fl > W.flavors.length) it.fl = W.flavors.length; }); K.toast(`${f} removed. Save to apply`); }
  else if (b.id === "addFl") { const v = $("#newFl").value.trim(); if (!v) return; if (W.flavors.includes(v)) return K.toast("That flavor is already there"); W.flavors.push(v); W.flavorGroup = W.flavorGroup || {}; if ($("#newFlG").value) W.flavorGroup[v] = $("#newFlG").value; }
  else if (b.dataset.fg) { const f = W.flavors[+b.dataset.fg]; W.flavorGroup = W.flavorGroup || {}; const g = W.flavorGroup[f]; if (g === "hf") W.flavorGroup[f] = "sf"; else if (g === "sf") delete W.flavorGroup[f]; else W.flavorGroup[f] = "hf"; }
  else if (b.dataset.deldip) W.dips.splice(+b.dataset.deldip, 1);
  else if (b.id === "addDip") { const v = $("#newDip").value.trim(); if (!v) return; if (W.dips.some((d) => d[0] === v)) return K.toast("That dip is already there"); W.dips.push([v, "#f4ecd2"]); }
  else if (b.dataset.cup) { const i = +b.dataset.cup; [W.categories[i - 1], W.categories[i]] = [W.categories[i], W.categories[i - 1]]; }
  else if (b.dataset.cdel) { const c = W.categories[+b.dataset.cdel]; if (W.items.some((it) => it.c === c[0])) return K.toast("Move or delete the items in this category first"); W.categories.splice(+b.dataset.cdel, 1); }
  else if (b.id === "addCat") { const v = $("#newCat").value.trim(); if (!v) return; let id = v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "cat"; while (W.categories.some((c) => c[0] === id)) id += "2"; W.categories.push([id, v, "", "", ""]); }
  else return;
  render();
});

/* item dialog (uses the shared pop-up from the stock tab) */
const MOD = $("#smodal"), BOX = $("#smbox");
function itemDialog(ix) {
  const it = ix == null ? { id: "", c: W.categories[0][0], n: "", d: "", p: 0, a: { k: "box" } } : structuredClone(W.items[ix]);
  const allDips = W.dips.map((d) => d[0]);
  BOX.innerHTML = `<h2>${ix == null ? "Add item" : "Edit " + esc(it.n)}</h2>
  <div class="formgrid">
    <div class="f"><label for="iId">Code</label><input id="iId" type="text" maxlength="6" value="${esc(it.id)}" placeholder="e.g. B4"><span class="err">Use up to 6 letters or numbers, not already used</span></div>
    <div class="f"><label for="iP">Price (₱)</label><input id="iP" type="text" inputmode="numeric" value="${it.p}"></div>
  </div>
  <div class="f"><label for="iN">Name</label><input id="iN" type="text" maxlength="50" value="${esc(it.n)}"><span class="err">Add a name</span></div>
  <div class="f"><label for="iC">Category</label><select id="iC">${W.categories.map((c) => `<option value="${esc(c[0])}" ${c[0] === it.c ? "selected" : ""}>${esc(c[1])}</option>`).join("")}</select></div>
  <div class="f"><label for="iD">Description</label><input id="iD" type="text" maxlength="120" value="${esc(it.d || "")}" placeholder="e.g. 3 pcs boneless chicken, rice & dip"></div>
  <div class="f"><label for="iDtl">Description in Tagalog <small class="backend">optional</small></label><input id="iDtl" type="text" maxlength="120" value="${esc(it.d_tl || "")}"></div>
  <div class="formgrid">
    <div class="f"><label for="iPcs">Pieces of chicken</label><input id="iPcs" type="text" inputmode="numeric" value="${it.pcs || 0}"></div>
    <div class="f"><label for="iFl">Flavors to pick</label><input id="iFl" type="text" inputmode="numeric" value="${it.fl || 0}"></div>
    <div class="f"><label for="iDp">Dips to pick</label><input id="iDp" type="text" inputmode="numeric" value="${it.dp || 0}"></div>
    <div class="f"><label for="iFs">Which flavors?</label><select id="iFs"><option value="">All flavors</option><option value="hf" ${it.flSet === "hf" ? "selected" : ""}>House favorites only</option><option value="sf" ${it.flSet === "sf" ? "selected" : ""}>Signature only</option></select></div>
  </div>
  <div class="f"><label for="iDl">Which dips can they pick?</label><select id="iDl"><option value="">Any dip from the dips list</option><option value="custom" ${it.dipList ? "selected" : ""}>Only these (type below)</option></select><input id="iDlc" type="text" placeholder="e.g. Chocolate, Caramel" value="${esc((it.dipList || []).join(", "))}" ${it.dipList ? "" : "hidden"} style="margin-top:6px"><small class="backend">Dips list: ${esc(allDips.join(", "))}</small></div>
  <div class="formgrid">
    <div class="f"><label for="iK">Picture (until you upload a photo)</label><select id="iK">${KINDS.map(([k, l]) => `<option value="${k}" ${it.a && it.a.k === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    <div class="f"><label for="iTag">Badge <small class="backend">optional</small></label><input id="iTag" type="text" maxlength="20" value="${esc(it.tag || "")}" placeholder="e.g. New!"></div>
  </div>
  <label class="toggle" style="margin:4px 0 14px"><input type="checkbox" id="iHid" ${it.hidden ? "checked" : ""}> Hide from customers</label>
  <p class="backend">Upload a photo for this item in Settings → Menu and photos after saving.</p>
  <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">${ix == null ? "<span></span>" : '<button class="btn ghost" id="iDel" style="color:var(--red)">Delete item</button>'}<div style="display:flex;gap:8px"><button class="btn ghost" data-cancel>Cancel</button><button class="btn" id="iOk">${ix == null ? "Add" : "Done"}</button></div></div>`;
  $("#iDl").onchange = (e) => { $("#iDlc").hidden = e.target.value !== "custom"; };
  const num = (id, hi) => Math.max(0, Math.min(hi, parseInt(($(id).value || "").replace(/\D/g, "")) || 0));
  $("#iOk").onclick = () => {
    const id = $("#iId").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""), n = $("#iN").value.trim();
    const dupe = W.items.some((x, j) => x.id === id && j !== ix);
    $("#iId").closest(".f").classList.toggle("bad", !id || dupe); $("#iN").closest(".f").classList.toggle("bad", !n);
    if (!id || dupe || !n) return;
    const o = { ...it, id, n, c: $("#iC").value, p: num("#iP", 100000), d: $("#iD").value.trim(), a: { ...(it.a || {}), k: $("#iK").value } };
    const dtl = $("#iDtl").value.trim(); if (dtl) o.d_tl = dtl; else delete o.d_tl;
    for (const [k, sel, hi] of [["pcs", "#iPcs", 200], ["fl", "#iFl", W.flavors.length], ["dp", "#iDp", 10]]) { const v = num(sel, hi); if (v) o[k] = v; else delete o[k]; }
    if ($("#iFs").value) o.flSet = $("#iFs").value; else delete o.flSet;
    if (o.pcs && !o.a.t) o.a.t = Math.min(o.pcs, 9);
    const dl = $("#iDl").value === "custom" ? $("#iDlc").value.split(",").map((x) => x.trim()).filter(Boolean) : [];
    if (dl.length) o.dipList = dl; else delete o.dipList;
    const tag = $("#iTag").value.trim(); if (tag) o.tag = tag; else delete o.tag;
    if ($("#iHid").checked) o.hidden = true; else delete o.hidden;
    if (ix == null) W.items.push(o); else W.items[ix] = o;
    MOD.hidden = true; render();
  };
  const del = $("#iDel");
  if (del) del.onclick = () => { if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Tap again to delete"; return; } W.items.splice(ix, 1); MOD.hidden = true; render(); K.toast("Item removed. Save to apply"); };
  MOD.hidden = false; $("#iN").focus();
}

$("#menuUndo").onclick = () => { W = structuredClone(ORIG); render(); };
$("#menuSaveBtn").onclick = async () => {
  const b = $("#menuSaveBtn"); b.disabled = true; b.textContent = "Saving…";
  try {
    const r = await K.call("admin/menu", { method: "PUT", body: W });
    ORIG = r; W = structuredClone(r); UT.menu = r; UT.byId = Object.fromEntries(r.items.map((m) => [m.id, m]));
    render(); K.toast("Menu saved. Customers see it on their next refresh");
  } catch (e) {
    K.toast({ flavors: "Add at least one flavor", categories: "Add at least one category", items: "Add at least one item", item_id: "Two items have the same code", item_name: "An item is missing its name", item_category: "An item's category was removed" }[e.code] || "Could not save the menu");
  }
  b.disabled = false; b.textContent = "Save menu";
};
})();
