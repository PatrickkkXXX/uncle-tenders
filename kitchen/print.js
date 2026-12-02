/* Receipts, kitchen slips, cash drawer and the "take payment" window for the kitchen page.
   Printing methods (chosen per device in Settings → Receipt printer):
   - "bt":     Bluetooth straight from Chrome (Android phone/tablet or a computer). Tap Connect once per shift.
   - "rawbt":  the free RawBT app on Android, which works with almost any Bluetooth receipt printer.
   - "dialog": the normal print window, for printers installed on a computer (USB / Wi-Fi).
   The cash drawer opens through the printer, so it only works if its cable is plugged into the printer. */
(() => {
const { esc, peso, clock } = UT;
const $ = (s) => document.querySelector(s);
const KEY = "ut-print";
const DEF = { method: "bt", width: 58, drawerMode: "receipt", autoReceipt: true, autoSlip: false, header: "", footer: "Salamat po! Come again.", copies: 1 };
let CFG = (() => { try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); if (!v.drawerMode && v.drawer === false) v.drawerMode = "off"; delete v.drawer; return { ...DEF, ...v }; } catch (e) { return { ...DEF }; } })();
/* cash drawer: "receipt" = opens every time a receipt prints, "cash" = only for cash payments, "off" = only with the Open drawer button */
const autoKick = (via) => CFG.method !== "dialog" && (CFG.drawerMode === "receipt" || (CFG.drawerMode === "cash" && via === "cash"));
const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(CFG)); } catch (e) {} };
const toast = (t) => (window.KITCHEN ? window.KITCHEN.toast(t) : null);

/* ---------- ESC/POS ---------- */
const ascii = (s) => String(s ?? "").replace(/₱/g, "P").replace(/[×✕]/g, "x").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[·•]/g, "-").replace(/[–—]/g, "-").replace(/ñ/g, "n").replace(/Ñ/g, "N").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e\n]/g, "");
function wrap(s, w) { const out = []; for (const para of ascii(s).split("\n")) { let line = ""; for (const word of para.split(" ")) { if ((line + " " + word).trim().length > w) { if (line) out.push(line); line = word.length > w ? word.slice(0, w) : word; } else line = (line + " " + word).trim(); } out.push(line); } return out; }
class Esc {
  constructor(cols) { this.b = []; this.cols = cols; }
  raw(...x) { this.b.push(...x); return this; }
  init() { return this.raw(0x1b, 0x40, 0x1b, 0x74, 0x00); }
  align(n) { return this.raw(0x1b, 0x61, n); }
  bold(on) { return this.raw(0x1b, 0x45, on ? 1 : 0); }
  size(w, h) { return this.raw(0x1d, 0x21, ((w - 1) << 4) | (h - 1)); }
  text(s) { for (const ch of ascii(s)) this.b.push(ch.charCodeAt(0)); return this; }
  line(s = "") { return this.text(s).raw(0x0a); }
  lines(s, w) { w = w || this.cols; const ind = (/^ */.exec(ascii(s)) || [""])[0]; wrap(ascii(s).slice(ind.length), w - ind.length).forEach((l) => this.line(ind + l)); return this; }
  two(l, r, w) { w = w || this.cols; l = ascii(l); r = ascii(r); const room = w - r.length - 1; const ls = wrap(l, Math.max(8, room)); ls.forEach((x, i) => this.line(i === ls.length - 1 ? x + " ".repeat(Math.max(1, w - x.length - r.length)) + r : x)); return this; }
  rule(ch = "-") { return this.line(ch.repeat(this.cols)); }
  feed(n) { return this.raw(0x1b, 0x64, n); }
  cut() { return this.raw(0x1d, 0x56, 0x42, 0x00); }
  kick() { return this.raw(0x1b, 0x70, 0x00, 0x19, 0xfa); }
  bytes() { return new Uint8Array(this.b); }
}
const cols = () => (CFG.width === 80 ? 48 : 32);
const when = (t) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t));
const PAYL = { cash: "Cash", card: "Card", gcash: "GCash", maya: "Maya", counter: "Pay at counter" };

function receiptBytes(o, opt = {}) {
  const shop = (UT.menu && UT.menu.shop) || { name: "Uncle Tenders" }, e = new Esc(cols());
  e.init().align(1).bold(true).size(2, 2).line(shop.name || "Uncle Tenders").size(1, 1).bold(false);
  if (CFG.header) e.lines(CFG.header);
  e.line("ORDER SLIP - NOT AN OFFICIAL RECEIPT").align(0).rule();
  e.bold(true).two(`Order #${o.no}`, o.mode === "dine" ? `Table ${o.table}` : "Take-out").bold(false);
  e.line(when(o.at));
  if (o.name) e.line(`Name: ${o.name}`);
  e.rule();
  for (const l of o.lines || []) { e.two(`${l.qty}x ${l.n}`, peso(l.t)); (l.o || []).forEach((x) => e.lines("  " + x)); }
  e.rule();
  if (o.discount) { e.two("Subtotal", peso(o.subtotal ?? o.total + o.discount)); e.two("Stamp card reward", "-" + peso(o.discount)); }
  const sp = o.sp, spL = sp && (sp.type === "pwd" ? "PWD" : "Senior citizen");
  if (sp) {
    e.two("Amount", peso(sp.base));
    if (sp.count < sp.diners) e.two(`${spL} share ${sp.count}/${sp.diners}`, peso(sp.share));
    if (sp.vatEx) e.two("Less VAT exempt (12%)", "-" + peso(sp.vatEx));
    e.two(`Less ${sp.type === "pwd" ? "PWD" : "SC"} discount 20%`, "-" + peso(sp.d20));
  }
  e.bold(true).size(1, 2).two("TOTAL", peso(o.total)).size(1, 1).bold(false);
  const via = o.paidVia || (o.pay === "counter" ? "" : o.pay);
  if (o.paid) {
    e.two("Paid by", PAYL[via] || "Paid");
    if (via === "cash" && o.cashIn) { e.two("Cash", peso(o.cashIn)); e.bold(true).two("Change", peso(o.change || 0)).bold(false); }
    if (o.payNote) e.two("Ref", o.payNote);
    if (o.payRef && via !== "cash") e.two("Ref", o.payRef);
  } else e.line("NOT YET PAID");
  if (sp) { e.rule().line(`${spL} ID no: ${sp.idNo}`); if (sp.name) e.line(`Name: ${sp.name}`); e.feed(2).line("Signature: ______________________"); }
  e.rule().align(1);
  if (CFG.footer) e.lines(CFG.footer);
  e.feed(3).cut();
  if (opt.kick) e.kick();
  return e.bytes();
}
function slipBytes(o) {
  const e = new Esc(cols());
  e.init().align(1).bold(true).size(2, 2).line(`#${o.no}`).line(o.mode === "dine" ? `TABLE ${o.table}` : "TAKE-OUT").size(1, 1).bold(false);
  e.line(clock(o.at) + (o.mode === "dine" ? "" : " - " + o.when)).align(0).rule();
  for (const l of o.lines || []) { e.bold(true).size(1, 2).lines(`${l.qty}x ${l.n}`).size(1, 1).bold(false); (l.o || []).forEach((x) => e.lines("   " + x)); }
  if (o.note) { e.rule().bold(true).lines("NOTE: " + o.note).bold(false); }
  e.rule().line(o.name || "").feed(3).cut();
  return e.bytes();
}
function kickBytes() { return new Esc(cols()).init().kick().bytes(); }
function testBytes() { const e = new Esc(cols()); e.init().align(1).bold(true).size(2, 2).line("PRINTER OK").size(1, 1).bold(false).line(`${CFG.width} mm paper`).line(when(Date.now())).align(0).rule().two("Left side", "Right"); e.line("0123456789".repeat(5).slice(0, cols())).feed(3).cut(); return e.bytes(); }

/* ---------- transports ---------- */
const SERVICES = ["000018f0-0000-1000-8000-00805f9b34fb", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "0000ff00-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb", "0000fee7-0000-1000-8000-00805f9b34fb", "0000ae30-0000-1000-8000-00805f9b34fb", "0000ab00-0000-1000-8000-00805f9b34fb"];
let BT = { device: null, ch: null };
async function findChar(server) {
  for (const s of SERVICES) {
    try { const svc = await server.getPrimaryService(s); for (const c of await svc.getCharacteristics()) if (c.properties.writeWithoutResponse || c.properties.write) return c; } catch (e) {}
  }
  throw new Error("This printer didn't offer a way to print over Bluetooth from the browser. Try the RawBT method.");
}
async function btConnect(pick) {
  if (!navigator.bluetooth) throw new Error(/iPad|iPhone|Macintosh/.test(navigator.userAgent) && "ontouchend" in document ? "Safari can't use Bluetooth printers. Open this kitchen page in the Bluefy app to print." : "This browser can't use Bluetooth. Use Chrome on Android or a computer, Bluefy on iPad, or the RawBT method.");
  if (pick || !BT.device) {
    let dev = null;
    if (!pick && navigator.bluetooth.getDevices) { try { const ds = await navigator.bluetooth.getDevices(); dev = ds.find((d) => d.id === CFG.btId) || null; } catch (e) {} }
    if (!dev) dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    BT.device = dev; BT.ch = null; CFG.btId = dev.id; CFG.btName = dev.name || "Printer"; saveCfg();
    dev.addEventListener("gattserverdisconnected", () => { BT.ch = null; renderSettings(); });
  }
  if (!BT.device.gatt.connected || !BT.ch) { const server = await BT.device.gatt.connect(); BT.ch = await findChar(server); }
  renderSettings();
}
async function btWrite(bytes) {
  await btConnect(false);
  const ch = BT.ch, noResp = ch.properties.writeWithoutResponse && typeof ch.writeValueWithoutResponse === "function";
  const put = (part) => (noResp ? ch.writeValueWithoutResponse(part) : ch.writeValue(part));
  let n = CFG.chunk || 100;
  for (let i = 0; i < bytes.length; ) {
    const part = bytes.slice(i, i + n);
    try { await put(part); i += part.length; }
    catch (e) { if (n > 20) { n = 20; CFG.chunk = 20; saveCfg(); continue; } throw e; }
    await new Promise((r) => setTimeout(r, n <= 20 ? 15 : 30));
  }
}
function rawbtSend(bytes) {
  let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  location.href = "intent:base64," + btoa(bin) + "#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;";
}
function dialogPrint(html) {
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(f);
  const w = CFG.width === 80 ? "72mm" : "48mm";
  f.contentDocument.write(`<!DOCTYPE html><html><head><title>Receipt</title><style>@page{size:${CFG.width}mm auto;margin:2mm}body{font:12px/1.35 "Courier New",monospace;width:${w};margin:0;color:#000}pre{white-space:pre-wrap;margin:0;font:inherit}</style></head><body><pre>${esc(html)}</pre></body></html>`);
  f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 3000); }, 250);
}
/* plain-text version of the same bytes for the print window */
function asText(bytes) { let s = "", skip = 0; for (let i = 0; i < bytes.length; i++) { const b = bytes[i]; if (b === 0x1b || b === 0x1d) { const nx = bytes[i + 1]; skip = nx === 0x40 ? 1 : nx === 0x70 ? 4 : nx === 0x56 ? 3 : nx === 0x74 ? 2 : 2; i += skip; continue; } if (b === 0x0a || (b >= 0x20 && b < 0x7f)) s += String.fromCharCode(b); } return s; }

async function send(bytes, label, rest) {
  try {
    for (let c = 0; c < Math.max(1, CFG.copies || 1); c++) {
      if (CFG.method === "rawbt") { rawbtSend(bytes); break; }
      if (CFG.method === "dialog") { dialogPrint(asText(bytes)); break; }
      await btWrite(c === 0 || !rest ? bytes : rest);
    }
    if (CFG.method === "bt") toast(label + " printed");
    return true;
  } catch (e) {
    toast(e && e.name === "NotFoundError" ? "No printer picked" : (e && e.message) || "Printing failed. Check the printer is on and nearby");
    return false;
  }
}
window.PRINT = {
  cfg: () => CFG,
  receipt: (o, opt = {}) => { const kick = opt.kick !== undefined ? !!opt.kick : autoKick(o.paidVia); return send(receiptBytes(o, { ...opt, kick }), "Receipt", kick ? receiptBytes(o, { ...opt, kick: false }) : null); },
  slip: (o) => send(slipBytes(o), "Kitchen slip"),
  kick: () => (CFG.method === "dialog" ? toast("Open the drawer by hand (print window can't open it)") : send(kickBytes(), "Drawer")),
  autoSlipOk: () => CFG.autoSlip && CFG.method === "bt" && BT.ch && BT.device && BT.device.gatt.connected,
  pay: payDialog,
  preview: (o) => asText(receiptBytes(o)),
  previewSlip: (o) => asText(slipBytes(o)),
};

/* ---------- take payment ---------- */
function payDialog(o) {
  return new Promise((resolve) => {
    const MOD = $("#smodal"), BOX = $("#smbox");
    let via = o.pay === "gcash" || o.pay === "maya" ? o.pay : "cash";
    const SP = { type: "", idNo: "", name: "", diners: 1, count: 1 };
    const vat = !!(window.KITCHEN && window.KITCHEN.sets && window.KITCHEN.sets().vat);
    /* same maths as the server */
    const spCalc = () => { if (!SP.type) return null; const r2 = (x) => Math.round(x * 100) / 100, share = (o.total * SP.count) / SP.diners, net = vat ? share / 1.12 : share, vatEx = r2(vat ? share - net : 0), d20 = r2(net * 0.2); return { share: r2(share), vatEx, d20, disc: r2(vatEx + d20) }; };
    const due = () => { const c = spCalc(); return Math.round((o.total - (c ? c.disc : 0)) * 100) / 100; };
    const draw = () => {
      const c = spCalc(), D = due(), opt = (n, sel) => Array.from({ length: n }, (_, i) => `<option ${i + 1 === sel ? "selected" : ""}>${i + 1}</option>`).join("");
      BOX.innerHTML = `<h2>Take payment · #${esc(o.no)}</h2>
      <div style="font-family:'Archivo Black',sans-serif;font-size:40px;line-height:1.1;margin:4px 0 12px">${c ? `<s style="font-size:22px;color:#8a7a74;margin-right:8px">${peso(o.total)}</s>` : ""}${peso(D)}</div>
      ${o.sp ? "" : `<div class="seg" role="group" aria-label="Discount" style="margin-bottom:10px">${[["", "No discount"], ["senior", "Senior citizen"], ["pwd", "PWD"]].map(([k, l]) => `<button data-sp="${k}" aria-pressed="${SP.type === k}">${l}</button>`).join("")}</div>`}
      ${c ? `<div class="refbox" style="margin-bottom:12px">
        <div class="formgrid"><div class="f" id="f-spid" style="margin:0"><label for="spId">${SP.type === "pwd" ? "PWD" : "Senior citizen"} ID number</label><input id="spId" type="text" maxlength="30" autocomplete="off" value="${esc(SP.idNo)}"><span class="err">Check the ID and type its number</span></div>
        <div class="f" style="margin:0"><label for="spName">Name on ID</label><input id="spName" type="text" maxlength="60" autocomplete="off" value="${esc(SP.name)}"></div>
        <div class="f" style="margin:0"><label for="spDin">People sharing this order</label><select id="spDin">${opt(20, SP.diners)}</select></div>
        <div class="f" style="margin:0"><label for="spCnt">${SP.type === "pwd" ? "PWDs" : "Seniors"} with ID among them</label><select id="spCnt">${opt(SP.diners, SP.count)}</select></div></div>
        <div style="margin-top:10px;font-size:15px">${SP.count < SP.diners ? `Their share: ${peso(o.total)} × ${SP.count}/${SP.diners} = <strong>${peso(c.share)}</strong><br>` : ""}${vat ? `VAT exempt (12%): −${peso(c.vatEx)}<br>` : ""}20% discount: −${peso(c.d20)}<br><strong>Discount: −${peso(c.disc)}</strong></div></div>` : ""}
      <div class="seg" role="group" aria-label="Paid by">${[["cash", "Cash"], ["card", "Card"], ["gcash", "GCash"], ["maya", "Maya"]].map(([k, l]) => `<button data-via="${k}" aria-pressed="${via === k}">${l}</button>`).join("")}</div>
      ${via === "cash" ? `<div class="f"><label for="cashIn">Cash received</label><input id="cashIn" type="text" inputmode="decimal" placeholder="${D}" autocomplete="off"></div>
        <div class="chips" style="margin-bottom:12px">${[...new Set([D, Math.ceil(D / 100) * 100, Math.ceil(D / 500) * 500, Math.ceil(D / 1000) * 1000])].map((v) => `<button class="chip" data-cash="${v}">${v === D ? "Exact" : peso(v)}</button>`).join("")}</div>
        <div class="lowbar" id="changeBox" style="font-size:20px;justify-content:space-between"><span>Change (sukli)</span><strong id="changeAmt">${peso(0)}</strong></div>`
      : via === "card" ? `<p>Charge <strong>${peso(D)}</strong> on the card terminal first, then confirm here.</p><div class="f"><label for="payNote">Approval code <small class="backend">optional</small></label><input id="payNote" type="text" maxlength="40" autocomplete="off"></div>`
      : `${o.payRef ? `<div class="refbox" style="margin-bottom:12px">Customer sent ref no. <strong>${esc(o.payRef)}</strong>. Check it in your ${via === "maya" ? "Maya" : "GCash"} app.</div>` : ""}<div class="f"><label for="payNote">Reference number <small class="backend">optional</small></label><input id="payNote" type="text" maxlength="40" value="${esc(o.payRef || "")}" autocomplete="off"></div>`}
      <label class="toggle" style="margin:4px 8px 8px 0"><input type="checkbox" id="pPrint" ${CFG.autoReceipt ? "checked" : ""}> Print receipt</label>
      ${CFG.method !== "dialog" ? `<label class="toggle" style="margin:4px 0 8px"><input type="checkbox" id="pKick" ${autoKick(via) ? "checked" : ""}> Open cash drawer</label>` : ""}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px"><button class="btn ghost" id="pCancel">Cancel</button><button class="btn" id="pOk">Mark paid</button></div>`;
      BOX.querySelectorAll("[data-via]").forEach((b) => (b.onclick = () => { via = b.dataset.via; draw(); }));
      BOX.querySelectorAll("[data-sp]").forEach((b) => (b.onclick = () => { SP.type = b.dataset.sp; draw(); if (SP.type) setTimeout(() => $("#spId").focus(), 50); }));
      if (c) { $("#spId").oninput = (e) => { SP.idNo = e.target.value; $("#f-spid").classList.remove("bad"); }; $("#spName").oninput = (e) => (SP.name = e.target.value);
        $("#spDin").onchange = (e) => { SP.diners = +e.target.value; SP.count = Math.min(SP.count, SP.diners); draw(); }; $("#spCnt").onchange = (e) => { SP.count = +e.target.value; draw(); }; }
      const ci = $("#cashIn");
      const upd = () => { if (!ci) return; const v = parseFloat((ci.value || "").replace(/[,₱\s]/g, "")); const ch = (Number.isFinite(v) ? v : D) - D; $("#changeAmt").textContent = ch < 0 ? "Short " + peso(-ch) : peso(Math.round(ch * 100) / 100); $("#changeBox").classList.toggle("out", ch < 0); $("#pOk").disabled = ch < 0; };
      if (ci) { ci.oninput = upd; BOX.querySelectorAll("[data-cash]").forEach((b) => (b.onclick = () => { ci.value = b.dataset.cash; upd(); })); upd(); setTimeout(() => ci.focus(), 50); }
      $("#pCancel").onclick = () => { MOD.hidden = true; resolve(null); };
      $("#pOk").onclick = () => {
        if (c && !SP.idNo.trim()) { $("#f-spid").classList.add("bad"); $("#spId").focus(); return; }
        const r = { paidVia: via, print: $("#pPrint").checked, kick: !!($("#pKick") && $("#pKick").checked) };
        if (c) r.sp = { type: SP.type, idNo: SP.idNo.trim(), name: SP.name.trim(), diners: SP.diners, count: SP.count };
        if (via === "cash") { const v = parseFloat((ci.value || "").replace(/[,₱\s]/g, "")); r.cashIn = Number.isFinite(v) ? v : D; r.change = Math.round((r.cashIn - D) * 100) / 100; }
        else { const n = $("#payNote"); r.payNote = n ? n.value.trim() : ""; }
        MOD.hidden = true; resolve(r);
      };
    };
    draw(); MOD.hidden = false;
  });
}

/* ---------- settings panel ---------- */
function renderSettings() {
  const box = $("#printSet"); if (!box) return;
  const btOk = BT.device && BT.device.gatt && BT.device.gatt.connected && BT.ch;
  box.innerHTML = `
  <div class="f"><label for="pMethod">How this device prints</label><select id="pMethod">
    <option value="bt" ${CFG.method === "bt" ? "selected" : ""}>Bluetooth (Bluefy app on iPad, or Chrome on Android/computer)</option>
    <option value="rawbt" ${CFG.method === "rawbt" ? "selected" : ""}>RawBT app (Android, works with most Bluetooth printers)</option>
    <option value="dialog" ${CFG.method === "dialog" ? "selected" : ""}>Print window (printer installed on a computer)</option></select></div>
  ${CFG.method === "bt" && !navigator.bluetooth ? `<div class="lowbar"><span><strong>This browser can't reach Bluetooth printers.</strong> On iPad, install the free <strong>Bluefy</strong> app, open this kitchen page in it, then tap Connect printer.</span></div>` : ""}
  ${CFG.method === "bt" ? `<p style="margin:0 0 10px">${btOk ? `<span class="chipst ok">Connected</span> ${esc(CFG.btName || "")}` : `<span class="chipst low">Not connected</span> ${CFG.btName ? "Last used: " + esc(CFG.btName) : ""}`}</p><button class="btn sm" id="pConnect" style="margin-bottom:12px">${btOk ? "Change printer" : CFG.btName ? "Reconnect printer" : "Connect printer"}</button>`
    : CFG.method === "rawbt" ? `<p class="backend" style="margin-top:0">Install <strong>RawBT</strong> from the Play Store, pair your printer in it once, then printing from here opens RawBT and prints.</p>` : `<p class="backend" style="margin-top:0">Uses the computer's print window. Choose your receipt printer there. The cash drawer can't be opened this way.</p>`}
  <div class="formgrid">
    <div class="f"><label for="pWidth">Paper width</label><select id="pWidth"><option value="58" ${CFG.width === 58 ? "selected" : ""}>58 mm (small)</option><option value="80" ${CFG.width === 80 ? "selected" : ""}>80 mm (wide)</option></select></div>
    <div class="f"><label for="pCopies">Receipt copies</label><select id="pCopies"><option value="1" ${CFG.copies === 1 ? "selected" : ""}>1</option><option value="2" ${CFG.copies === 2 ? "selected" : ""}>2</option></select></div>
  </div>
  <div class="f"><label for="pHeader">Top of receipt <small class="backend">address, phone, business details</small></label><textarea id="pHeader" maxlength="200" placeholder="123 Rizal St, Quezon City&#10;0917 555 0123">${esc(CFG.header)}</textarea></div>
  <div class="f"><label for="pFooter">Bottom of receipt</label><input id="pFooter" type="text" maxlength="80" value="${esc(CFG.footer)}"></div>
  <div class="f"><label for="pDrawerMode">Open the cash drawer automatically</label><select id="pDrawerMode" ${CFG.method === "dialog" ? "disabled" : ""}>
    <option value="receipt" ${CFG.drawerMode === "receipt" ? "selected" : ""}>On: every receipt</option>
    <option value="cash" ${CFG.drawerMode === "cash" ? "selected" : ""}>On: cash payments only</option>
    <option value="off" ${CFG.drawerMode === "off" ? "selected" : ""}>Off: use the Open drawer button</option></select>
    <small class="backend">${CFG.method === "dialog" ? "The print window can't open the drawer. Use Bluetooth or RawBT." : "You can still untick \"Open cash drawer\" on a single payment. The drawer cable must be plugged into the printer."}</small></div>
  <label class="toggle" style="margin:0 8px 8px 0"><input type="checkbox" id="pAutoR" ${CFG.autoReceipt ? "checked" : ""}> Print receipt when marked paid</label>
  <label class="toggle" style="margin:0 0 8px"><input type="checkbox" id="pAutoS" ${CFG.autoSlip ? "checked" : ""}> Print a kitchen slip for every new order</label>
  ${CFG.autoSlip && CFG.method !== "bt" ? '<p class="backend">Automatic kitchen slips only work with the Bluetooth method. With other methods, tap "Slip" on the order.</p>' : ""}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><button class="btn sm ghost" id="pTest">Print a test</button><button class="btn sm ghost" id="pKickT">Open drawer</button></div>
  <p class="backend">These settings are saved on this device only, so each phone or tablet can use its own printer. Receipts say "Order slip, not an official receipt".</p>`;
  const bind = (id, k, fn) => { const el = $(id); if (el) el.onchange = () => { CFG[k] = fn(el); saveCfg(); renderSettings(); }; };
  bind("#pMethod", "method", (el) => el.value); bind("#pWidth", "width", (el) => +el.value); bind("#pCopies", "copies", (el) => +el.value);
  bind("#pAutoR", "autoReceipt", (el) => el.checked); bind("#pDrawerMode", "drawerMode", (el) => el.value); bind("#pAutoS", "autoSlip", (el) => el.checked);
  $("#pHeader").oninput = (e) => { CFG.header = e.target.value; saveCfg(); };
  $("#pFooter").oninput = (e) => { CFG.footer = e.target.value; saveCfg(); };
  const c = $("#pConnect"); if (c) c.onclick = async () => { try { await btConnect(true); toast("Printer connected"); } catch (e) { toast(e && e.name === "NotFoundError" ? "No printer picked" : (e && e.message) || "Could not connect"); } };
  $("#pTest").onclick = () => send(testBytes(), "Test");
  $("#pKickT").onclick = () => window.PRINT.kick();
}
document.addEventListener("tab-settings", renderSettings);
document.addEventListener("kitchen-ready", renderSettings);
})();
