/* Staff tab: employees time in / time out with their own PIN. The manager (own PIN) adds employees,
   sets pay rates, fixes shifts, sees hours and estimated pay, and downloads the timesheet. */
(() => {
const { esc, peso, dayKey, clock } = UT;
const $ = (s) => document.querySelector(s);
let K = null, D = { staff: [], open: {}, today: {}, ot: { rate: 0, after: 8 }, mgrSet: false }, MGR = "", idleT = 0, RANGE = "week", A = null;
const MOD = () => $("#smodal"), BOX = () => $("#smbox");
const closeM = () => { MOD().hidden = true; };
const openM = (html) => { BOX().innerHTML = html; MOD().hidden = false; };
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const dur = (ms) => { const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; };
const hrs = (ms) => Math.round((ms / 3600e3) * 100) / 100;
const shift = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const mnlTime = (t) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
const fromLocal = (day, hm) => Date.parse(`${day}T${hm}:00+08:00`);
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const call = (path, o = {}) => K.call("admin/" + path, MGR ? { ...o, headers: { "x-mgr-pin": MGR } } : o);

document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; load(); setInterval(() => { if (!$("#staffView").hidden) load(); }, 30000); tick(); });
document.addEventListener("tab-staff", () => { if (K) load(); });
["click", "keydown", "pointermove"].forEach((ev) => document.addEventListener(ev, () => { if (MGR) { clearTimeout(idleT); idleT = setTimeout(lock, 10 * 60000); } }, { passive: true }));

async function load() {
  try { D = await K.call("admin/staff"); renderClock(); renderMgr(); }
  catch (e) { $("#clockGrid").innerHTML = '<p class="backend">Could not load the staff list. Check the internet and try again.</p>'; }
}
function tick() {
  const c = $("#bigClock"); if (c) { const now = new Date(); c.textContent = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(now); $("#bigDate").textContent = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric" }).format(now); }
  if (!$("#staffView").hidden) document.querySelectorAll("[data-since]").forEach((el) => (el.textContent = dur(Date.now() - +el.dataset.since)));
  setTimeout(tick, 1000);
}

/* ---------- time clock ---------- */
function renderClock() {
  const g = $("#clockGrid"), inNow = D.staff.filter((s) => D.open[s.id]).length;
  $("#clockSub").textContent = D.staff.length ? `${inNow} of ${D.staff.length} on shift now. Tap your name, then type your PIN.` : "";
  if (!D.staff.length) { g.innerHTML = `<p class="backend">No employees yet. ${$("#mgrBody") ? "The manager adds them below in <b>Manager</b>." : "The owner adds them on the owner page, under <b>Staff</b>."}</p>`; return; }
  const td = dayKey(Date.now()), today = (s, o) => ((D.today || {})[s.id] || 0) + (o && dayKey(o.in) === td && Date.now() - o.in < 16 * 3600e3 ? Date.now() - o.in : 0);
  g.innerHTML = D.staff.map((s) => { const o = D.open[s.id], long = o && Date.now() - o.in > 16 * 3600e3, t = today(s, o);
    return `<button class="ctile ${o ? "in" : ""} ${long ? "warn" : ""}" data-clock="${esc(s.id)}"><span class="av">${esc(initials(s.name))}</span><b>${esc(s.name)}</b>${s.role ? `<small>${esc(s.role)}</small>` : ""}
      <span class="cst">${o ? `<i></i>On shift since ${clock(o.in)}<br><span data-since="${o.in}">${dur(Date.now() - o.in)}</span>${long ? "<br>Forgot to time out?" : ""}` : "Off"}</span>
      ${t ? `<small class="ctoday">Today: ${dur(t)}</small>` : ""}<span class="cgo">${o ? "Time out" : "Time in"}</span></button>`; }).join("");
}
$("#clockGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-clock]"); if (b) pinPad(D.staff.find((s) => s.id === b.dataset.clock)); });

function pinPad(s) {
  if (!s) return;
  const o = D.open[s.id]; let pin = "";
  openM(`<div class="pinpad"><span class="av big">${esc(initials(s.name))}</span><h2>${esc(s.name)}</h2><p class="backend" style="margin:0">${o ? `Time out · on shift since ${clock(o.in)}` : "Time in"}</p>
    <div class="dots" id="pDots"></div><p class="perr" id="pErr" role="alert"></p>
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join("")}<button data-k="c" aria-label="Clear">Clear</button><button data-k="0">0</button><button data-k="b" aria-label="Delete">⌫</button></div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn ghost" id="pCancel" style="flex:1">Cancel</button><button class="btn" id="pOk" style="flex:2">${o ? "Time out" : "Time in"}</button></div></div>`);
  const dots = () => { $("#pDots").innerHTML = Array.from({ length: Math.max(4, pin.length) }, (_, i) => `<i class="${i < pin.length ? "on" : ""}"></i>`).join(""); };
  dots();
  const key = (k) => { $("#pErr").textContent = ""; if (k === "c") pin = ""; else if (k === "b") pin = pin.slice(0, -1); else if (pin.length < 6) pin += k; dots(); };
  BOX().querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => key(b.dataset.k)));
  const onKey = (e) => { if (MOD().hidden) return document.removeEventListener("keydown", onKey); if (/^\d$/.test(e.key)) key(e.key); else if (e.key === "Backspace") key("b"); else if (e.key === "Enter") submit(); else if (e.key === "Escape") { closeM(); document.removeEventListener("keydown", onKey); } };
  document.addEventListener("keydown", onKey);
  $("#pCancel").onclick = () => { closeM(); document.removeEventListener("keydown", onKey); };
  const submit = async () => {
    if (pin.length < 4) { $("#pErr").textContent = "Type your 4 to 6 digit PIN."; return; }
    $("#pOk").disabled = true;
    try {
      const r = await K.call("admin/clock", { method: "POST", body: { id: s.id, pin } });
      document.removeEventListener("keydown", onKey);
      BOX().innerHTML = `<div class="pinpad done"><span class="tick ${r.action}">✓</span><h2>${r.action === "in" ? "Timed in" : "Timed out"} · ${clock(r.action === "in" ? r.in : r.out)}</h2><p>${r.action === "in" ? `Have a good shift, ${esc(s.name.split(" ")[0])}!` : `You worked ${dur(r.out - r.in)}. Salamat, ${esc(s.name.split(" ")[0])}!`}</p></div>`;
      setTimeout(closeM, 2600); load();
    } catch (e) {
      $("#pOk").disabled = false; pin = ""; dots();
      $("#pErr").textContent = e.code === "locked" ? "Too many wrong PINs. Wait 2 minutes and try again." : e.code === "pin" ? "Wrong PIN. Try again." : "Could not save. Check the internet.";
      const pp = BOX().querySelector(".pinpad"); pp.classList.remove("shake"); void pp.offsetWidth; pp.classList.add("shake");
    }
  };
  $("#pOk").onclick = submit;
}

/* ---------- manager ---------- */
function lock() { MGR = ""; A = null; renderMgr(); }
function renderMgr() {
  const box = $("#mgrBody"); if (!box) return;
  if (!MGR) {
    box.innerHTML = D.mgrSet
      ? `<p class="backend" style="margin-top:0">Employees, pay rates, timesheets and fixes need the manager PIN.</p><div class="mrow2"><input id="mgrPin" type="password" inputmode="numeric" maxlength="8" placeholder="Manager PIN" autocomplete="off"><button class="btn ghost" id="mgrEye" type="button">Show</button><button class="btn" id="mgrGo">Unlock</button></div><p class="perr" id="mgrErr"></p><p class="backend" style="margin:4px 0 0">Forgot it? <button class="linkb" id="mgrForgot">Reset the manager PIN</button></p>`
      : `<p class="backend" style="margin-top:0">First, set a manager PIN (4 to 8 numbers). Only the manager can add employees, set pay and fix shifts. Write it down somewhere safe.</p><div class="mrow2"><input id="mgrNew" type="text" inputmode="numeric" maxlength="8" placeholder="New manager PIN" autocomplete="off"><input id="mgrNew2" type="text" inputmode="numeric" maxlength="8" placeholder="Type it again" autocomplete="off"><button class="btn" id="mgrSet">Set PIN</button></div><p class="perr" id="mgrErr"></p>`;
    const go = $("#mgrGo"), set = $("#mgrSet");
    if (go) {
      const f = async () => {
        const p = $("#mgrPin").value.replace(/\D/g, ""); if (p.length < 4) return ($("#mgrErr").textContent = "Type the 4 to 8 digit manager PIN.");
        go.disabled = true; $("#mgrErr").textContent = "Checking…";
        try { await K.call("admin/staff/check", { method: "POST", headers: { "x-mgr-pin": p } }); MGR = p; clearTimeout(idleT); idleT = setTimeout(lock, 10 * 60000); renderMgr(); }
        catch (e) { go.disabled = false; $("#mgrErr").textContent = e.status === 401 ? "Wrong manager PIN. Tap Show to check what you typed." : e.status === 403 ? "The manager section only opens on the owner page." : "Couldn't reach the server. Check the internet and try again."; }
      };
      go.onclick = f; $("#mgrPin").onkeydown = (e) => { if (e.key === "Enter") f(); };
      $("#mgrEye").onclick = () => { const i = $("#mgrPin"), show = i.type === "password"; i.type = show ? "text" : "password"; $("#mgrEye").textContent = show ? "Hide" : "Show"; };
      $("#mgrForgot").onclick = async (ev) => {
        const b = ev.target; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to clear the old PIN and set a new one"; return; }
        try { await K.call("admin/staff/mgr-reset", { method: "POST" }); D.mgrSet = false; K.toast("Manager PIN cleared. Set a new one."); renderMgr(); }
        catch (e) { $("#mgrErr").textContent = e.status === 403 ? "Only the owner passcode can reset it. Log in on the owner page." : "Couldn't reset. Try again."; }
      };
    }
    if (set) set.onclick = async () => { const a = $("#mgrNew").value.replace(/\D/g, ""), b = $("#mgrNew2").value.replace(/\D/g, ""); if (!/^\d{4,8}$/.test(a)) return ($("#mgrErr").textContent = "Use 4 to 8 numbers."); if (a !== b) return ($("#mgrErr").textContent = "The two PINs don't match."); try { await K.call("admin/staff/mgr", { method: "POST", body: { pin: a } }); D.mgrSet = true; MGR = a; K.toast("Manager PIN set. Don't forget it!"); renderMgr(); } catch (e) { $("#mgrErr").textContent = "Could not save."; } };
    return;
  }
  box.innerHTML = `<div class="mtop"><span class="chipst ok">Unlocked</span><button class="btn sm ghost" id="mgrLock">Lock</button><button class="btn sm ghost" id="mgrChange">Change manager PIN</button></div>
    <div class="panel inner"><div class="phead"><h3>Employees</h3><button class="btn sm" id="empAdd">Add employee</button></div><div id="empList"></div></div>
    <div class="panel inner"><div class="phead"><h3>Timesheet and pay</h3><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm ghost" id="shAdd">Add a shift</button><button class="btn sm ghost" id="tsDl">Download Excel</button></div></div>
      <div class="chips" id="tsRange" style="margin-bottom:10px">${[["week", "This week"], ["lastweek", "Last week"], ["half", "1st–15th"], ["half2", "16th–end"], ["month", "This month"], ["lastmonth", "Last month"]].map(([k, l]) => `<button class="chip" data-r="${k}" aria-pressed="${RANGE === k}">${l}</button>`).join("")}</div>
      <div class="otbar"><b>Overtime</b><label>Pay per OT hour ₱ <input id="otRate" type="text" inputmode="decimal" value="${D.ot ? D.ot.rate || "" : ""}" placeholder="0"></label><label>Starts after <input id="otAfter" type="text" inputmode="decimal" value="${D.ot ? D.ot.after : 8}"> hours a day</label><button class="btn sm" id="otSave">Save</button><span class="backend" id="otMsg"></span></div>
      <div id="tsBody"><p class="backend">Loading…</p></div></div>`;
  $("#mgrLock").onclick = lock;
  $("#mgrChange").onclick = changeMgr;
  $("#empAdd").onclick = () => empDialog(null);
  $("#shAdd").onclick = () => shiftDialog(null);
  $("#tsDl").onclick = download;
  const otLive = () => { if (!A) return; A.ot = { rate: Number($("#otRate").value.replace(/[₱,\s]/g, "")) || 0, after: Number($("#otAfter").value) || 8 }; $("#otMsg").textContent = "Not saved yet"; renderTs(); };
  $("#otRate").oninput = otLive; $("#otAfter").oninput = otLive;
  $("#otSave").onclick = async () => {
    const rate = $("#otRate").value.replace(/[₱,\s]/g, ""), after = $("#otAfter").value.trim();
    if (rate && !(Number(rate) >= 0)) return ($("#otMsg").textContent = "Type the peso amount, like 80.");
    if (!(Number(after) >= 1 && Number(after) <= 16)) return ($("#otMsg").textContent = "Hours must be 1 to 16.");
    try { const r = await call("staff/ot", { method: "PUT", body: { rate: Number(rate) || 0, after: Number(after) } }); D.ot = r.ot; if (A) A.ot = r.ot; $("#otMsg").textContent = "Saved"; K.toast("Overtime saved"); renderTs(); renderEmp(); }
    catch (e) { if (e.code === "mgr") return lock(); $("#otMsg").textContent = "Could not save."; }
  };
  $("#tsRange").onclick = (e) => { const b = e.target.closest("[data-r]"); if (!b) return; RANGE = b.dataset.r; document.querySelectorAll("#tsRange [data-r]").forEach((x) => x.setAttribute("aria-pressed", x === b)); loadTs(); };
  renderEmp(); loadTs();
}
function renderEmp() {
  const el = $("#empList"); if (!el) return;
  el.innerHTML = D.staff.length ? `<div class="scroll"><table class="dt"><thead><tr><th>Name</th><th>Job</th><th class="n">Pay rate</th><th class="n">Overtime</th><th></th></tr></thead><tbody>${D.staff.map((s) => `<tr><td><b>${esc(s.name)}</b>${s.hasPin ? "" : ' <span class="chipst low">no PIN</span>'}</td><td>${esc(s.role)}</td><td class="n">${s.rate ? `${peso(s.rate)} / ${s.rateType === "hour" ? "hour" : "day"}` : "–"}</td><td class="n">${s.otRate !== null && s.otRate !== undefined ? `${peso(s.otRate)} / h` : `<span class="backend">default</span>`}</td><td class="n"><button class="linkb" data-edit="${esc(s.id)}">Edit</button></td></tr>`).join("")}</tbody></table></div>` : '<p class="backend">No employees yet. Tap Add employee.</p>';
  el.onclick = (e) => { const b = e.target.closest("[data-edit]"); if (b) empDialog(D.staff.find((s) => s.id === b.dataset.edit)); };
}
function empDialog(s) {
  openM(`<h2>${s ? "Edit employee" : "Add employee"}</h2>
    <div class="f"><label for="eName">Name</label><input id="eName" type="text" maxlength="40" value="${esc(s ? s.name : "")}"></div>
    <div class="f"><label for="eRole">Job <small class="backend">optional, like Cook or Cashier</small></label><input id="eRole" type="text" maxlength="30" value="${esc(s ? s.role : "")}"></div>
    <div class="formgrid"><div class="f"><label for="eType">Paid</label><select id="eType"><option value="day" ${!s || s.rateType !== "hour" ? "selected" : ""}>Per day</option><option value="hour" ${s && s.rateType === "hour" ? "selected" : ""}>Per hour</option></select></div>
    <div class="f"><label for="eRate">Rate (₱)</label><input id="eRate" type="text" inputmode="decimal" value="${s && s.rate ? s.rate : ""}" placeholder="e.g. 500"></div></div>
    <div class="f"><label for="eOt">Overtime pay per hour (₱) <small class="backend">leave empty to use the shop default (${peso(D.ot ? D.ot.rate : 0)}/h)</small></label><input id="eOt" type="text" inputmode="decimal" value="${s && s.otRate !== null && s.otRate !== undefined ? s.otRate : ""}" placeholder="Default"></div>
    <div class="f"><label for="ePin">${s ? "New PIN <small class=\"backend\">leave empty to keep the old one</small>" : "PIN (4 to 6 numbers)"}</label><input id="ePin" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></div>
    <p class="backend" style="margin-top:0">Give the PIN to the employee privately. They type it to time in and out.</p>
    <p class="perr" id="eErr"></p>
    <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">${s ? '<button class="btn ghost" id="eDel" style="color:#a3170f">Remove employee</button>' : "<span></span>"}<span style="display:flex;gap:8px"><button class="btn ghost" id="eCancel">Cancel</button><button class="btn" id="eSave">Save</button></span></div>`);
  $("#eCancel").onclick = closeM;
  $("#eSave").onclick = async () => {
    const body = { id: s && s.id, name: $("#eName").value.trim(), role: $("#eRole").value.trim(), rateType: $("#eType").value, rate: $("#eRate").value.replace(/[₱,\s]/g, ""), otRate: $("#eOt").value.replace(/[₱,\s]/g, "") === "" ? null : $("#eOt").value.replace(/[₱,\s]/g, ""), pin: $("#ePin").value.trim() };
    if (!body.name) return ($("#eErr").textContent = "Type a name.");
    if (!s && !/^\d{4,6}$/.test(body.pin)) return ($("#eErr").textContent = "Give them a PIN of 4 to 6 numbers.");
    if (body.pin && !/^\d{4,6}$/.test(body.pin)) return ($("#eErr").textContent = "The PIN must be 4 to 6 numbers.");
    try { const r = await call("staff", { method: "PUT", body }); D.staff = r.staff; closeM(); K.toast("Saved"); renderClock(); renderEmp(); loadTs(); }
    catch (e) { if (e.code === "mgr") { lock(); closeM(); } $("#eErr").textContent = "Could not save."; }
  };
  const del = $("#eDel"); if (del) del.onclick = async () => {
    if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Tap again to remove"; return; }
    try { const r = await call(`staff/${encodeURIComponent(s.id)}`, { method: "DELETE" }); D.staff = r.staff; closeM(); K.toast("Removed. Their past shifts are kept."); renderClock(); renderEmp(); loadTs(); } catch (e) { $("#eErr").textContent = "Could not remove."; }
  };
}
function changeMgr() {
  openM(`<h2>Change manager PIN</h2><div class="f"><label for="mOld">Current PIN</label><input id="mOld" type="password" inputmode="numeric" maxlength="8"></div><div class="f"><label for="mNew">New PIN (4 to 8 numbers)</label><input id="mNew" type="password" inputmode="numeric" maxlength="8"></div><p class="perr" id="mErr"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" id="mC">Cancel</button><button class="btn" id="mS">Save</button></div>`);
  $("#mC").onclick = closeM;
  $("#mS").onclick = async () => { const n = $("#mNew").value.trim(); if (!/^\d{4,8}$/.test(n)) return ($("#mErr").textContent = "Use 4 to 8 numbers."); try { await K.call("admin/staff/mgr", { method: "POST", body: { pin: n, oldPin: $("#mOld").value.trim() } }); MGR = n; closeM(); K.toast("Manager PIN changed"); } catch (e) { $("#mErr").textContent = e.code === "pin" ? "The current PIN is wrong." : "Could not save."; } };
}

/* ---------- timesheet ---------- */
function range() {
  const t = dayKey(Date.now()), wd = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7, mon = shift(t, -wd), m1 = t.slice(0, 8) + "01";
  const endOf = (d) => { const x = new Date(d.slice(0, 8) + "01T00:00:00Z"); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  if (RANGE === "week") return [mon, shift(mon, 6)];
  if (RANGE === "lastweek") return [shift(mon, -7), shift(mon, -1)];
  if (RANGE === "half") return [m1, t.slice(0, 8) + "15"];
  if (RANGE === "half2") return [t.slice(0, 8) + "16", endOf(t)];
  if (RANGE === "lastmonth") { const p = shift(m1, -1); return [p.slice(0, 8) + "01", p]; }
  return [m1, endOf(t)];
}
async function loadTs() {
  const el = $("#tsBody"); if (!el) return;
  const [from, to] = range();
  try { A = await call(`attendance?from=${from}&to=${to}`); renderTs(); }
  catch (e) { if (e.code === "mgr") return lock(); el.innerHTML = '<p class="backend">Could not load the timesheet.</p>'; }
}
/* hours per shift: an open shift counts up to now, unless it's over 16 hours (probably forgot to time out) */
function sumUp() {
  const now = A.now || Date.now(), by = {};
  for (const s of A.shifts) {
    const end = s.out || (now - s.in < 16 * 3600e3 ? now : null), ms = end ? end - s.in : 0;
    const p = by[s.staff] || (by[s.staff] = { ms: 0, days: {}, open: 0, flag: 0 });
    p.ms += ms; p.days[s.day] = (p.days[s.day] || 0) + ms; if (!s.out) { if (end) p.open++; else p.flag++; }
  }
  const people = A.staff.filter((x) => by[x.id] || x.active).map((x) => {
    const p = by[x.id] || { ms: 0, days: {}, open: 0, flag: 0 }, dayMs = Object.values(p.days);
    const full = dayMs.filter((m) => m >= 4 * 3600e3).length, half = dayMs.filter((m) => m >= 3600e3 && m < 4 * 3600e3).length; /* under 1 hour: no day credit */
    const after = ((A.ot && A.ot.after) || 8) * 3600e3, otRate = x.otRate !== null && x.otRate !== undefined ? x.otRate : (A.ot && A.ot.rate) || 0;
    const ot = dayMs.reduce((a, m) => a + Math.max(0, m - after), 0);
    /* with an overtime rate: regular hours at the normal rate, overtime hours at the overtime rate */
    const base = x.rateType === "hour" ? hrs(otRate ? p.ms - ot : p.ms) * x.rate : (full + half / 2) * x.rate, otPay = otRate ? hrs(ot) * otRate : 0;
    const r2 = (v) => Math.round(v * 100) / 100;
    return { ...x, ms: p.ms, days: full + half / 2, worked: dayMs.length, ot, otRate, base: r2(base), otPay: r2(otPay), pay: r2(base + otPay), open: p.open, flag: p.flag };
  });
  return people;
}
function renderTs() {
  const el = $("#tsBody"), P = sumUp(), name = (id) => (A.staff.find((x) => x.id === id) || { name: "(removed)" }).name;
  const total = P.reduce((a, p) => a + p.pay, 0), otTotal = P.reduce((a, p) => a + p.otPay, 0), after = (A.ot && A.ot.after) || 8;
  const dayMs = {}, lastOf = {}, otDay = {};
  for (const s of A.shifts) if (s.out) { const k = s.staff + s.day; dayMs[k] = (dayMs[k] || 0) + (s.out - s.in); lastOf[k] = s.sid; }
  for (const k in dayMs) if (dayMs[k] > after * 3600e3) otDay[k] = dayMs[k] - after * 3600e3;
  el.innerHTML = `<p class="backend" style="margin:0 0 8px">${nice(A.from)} to ${nice(A.to)}</p>
    <div class="scroll"><table class="dt"><thead><tr><th>Employee</th><th class="n">Days</th><th class="n">Hours</th><th class="n">OT hours</th><th class="n">Rate</th><th class="n">Regular pay</th><th class="n">OT pay</th><th class="n">Estimated pay</th></tr></thead><tbody>
    ${P.map((p) => `<tr><td><b>${esc(p.name)}</b>${p.flag ? ' <span class="chipst out">forgot to time out</span>' : p.open ? ' <span class="chipst ok">on shift</span>' : ""}</td><td class="n">${p.days}</td><td class="n">${hrs(p.ms)}</td><td class="n">${p.ot ? hrs(p.ot) : "–"}</td><td class="n">${p.rate ? `${peso(p.rate)}/${p.rateType === "hour" ? "h" : "day"}` : "–"}</td><td class="n">${peso(Math.round(p.base))}</td><td class="n">${p.otPay ? peso(Math.round(p.otPay)) : p.ot && !p.otRate ? '<span class="backend">set rate</span>' : "–"}${p.otPay ? `<br><small class="backend">${hrs(p.ot)} h × ${peso(p.otRate)}</small>` : ""}</td><td class="n"><b>${peso(Math.round(p.pay))}</b></td></tr>`).join("") || '<tr><td colspan="8" class="backend">No employees yet.</td></tr>'}
    </tbody><tfoot><tr><td><b>Total</b></td><td></td><td class="n">${hrs(P.reduce((a, p) => a + p.ms, 0))}</td><td class="n">${hrs(P.reduce((a, p) => a + p.ot, 0)) || "–"}</td><td></td><td class="n">${peso(Math.round(total - otTotal))}</td><td class="n">${peso(Math.round(otTotal))}</td><td class="n"><b>${peso(Math.round(total))}</b></td></tr></tfoot></table></div>
    <p class="backend">Estimate only. OT hours = time worked past ${after} hours on one day. OT pay = OT hours × the overtime rate (the shop default above, or the employee's own rate). Daily-paid staff get a full day for 4 hours or more on a day, half a day for 1 to 4 hours, plus OT pay. Hourly staff get regular hours × rate plus OT pay. Holiday pay and deductions are not added.</p>
    <h3 style="margin:16px 0 8px">Shifts</h3>
    <div class="scroll" style="max-height:360px"><table class="dt"><thead><tr><th>Date</th><th>Employee</th><th>In</th><th>Out</th><th class="n">Hours</th><th></th></tr></thead><tbody>
    ${A.shifts.slice().reverse().map((s) => `<tr><td>${nice(s.day)}</td><td>${esc(name(s.staff))}</td><td>${clock(s.in)}</td><td>${s.out ? clock(s.out) + (dayKey(s.out) !== s.day ? " (next day)" : "") : '<span class="chipst low">still in</span>'}</td><td class="n">${s.out ? hrs(s.out - s.in) : "–"}${otDay[s.staff + s.day] && lastOf[s.staff + s.day] === s.sid ? `<br><small class="chipst low">+${hrs(otDay[s.staff + s.day])} h OT</small>` : ""}</td><td class="n"><button class="linkb" data-sh="${esc(s.sid)}">Edit</button></td></tr>`).join("") || '<tr><td colspan="6" class="backend">No shifts in these dates.</td></tr>'}
    </tbody></table></div>`;
  el.onclick = (e) => { const b = e.target.closest("[data-sh]"); if (b) shiftDialog(A.shifts.find((s) => s.sid === b.dataset.sh)); };
}
function shiftDialog(s) {
  const staff = (A && A.staff.filter((x) => x.active || (s && x.id === s.staff))) || D.staff, day = s ? s.day : dayKey(Date.now());
  openM(`<h2>${s ? "Fix a shift" : "Add a shift"}</h2>
    <div class="f"><label for="sStaff">Employee</label><select id="sStaff">${staff.map((x) => `<option value="${esc(x.id)}" ${s && s.staff === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
    <div class="formgrid"><div class="f"><label for="sDay">Date</label><input id="sDay" type="date" value="${day}"></div><div class="f"><label for="sIn">Time in</label><input id="sIn" type="time" value="${s ? mnlTime(s.in) : "10:00"}"></div></div>
    <div class="f"><label for="sOut">Time out <small class="backend">leave empty if still on shift. A time earlier than time in means the next day</small></label><input id="sOut" type="time" value="${s && s.out ? mnlTime(s.out) : ""}"></div>
    <p class="perr" id="sErr"></p>
    <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap">${s ? '<button class="btn ghost" id="sDel" style="color:#a3170f">Delete shift</button>' : "<span></span>"}<span style="display:flex;gap:8px"><button class="btn ghost" id="sC">Cancel</button><button class="btn" id="sS">Save</button></span></div>`);
  $("#sC").onclick = closeM;
  $("#sS").onclick = async () => {
    const d = $("#sDay").value, tin = fromLocal(d, $("#sIn").value || "00:00"); let tout = $("#sOut").value ? fromLocal(d, $("#sOut").value) : null;
    if (tout !== null && tout <= tin) tout += 24 * 3600e3;
    if (!d || !Number.isFinite(tin)) return ($("#sErr").textContent = "Pick the date and time in.");
    if (tout !== null && tout - tin > 24 * 3600e3) return ($("#sErr").textContent = "A shift can't be longer than 24 hours.");
    try { await call("attendance", { method: "PUT", body: { sid: s && s.sid, month: s && s.month, staff: $("#sStaff").value, in: tin, out: tout } }); closeM(); K.toast("Shift saved"); loadTs(); load(); }
    catch (e) { if (e.code === "mgr") { lock(); closeM(); } $("#sErr").textContent = "Could not save."; }
  };
  const del = $("#sDel"); if (del) del.onclick = async () => {
    if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Tap again to delete"; return; }
    try { await call(`attendance/${s.month}/${encodeURIComponent(s.sid)}`, { method: "DELETE" }); closeM(); K.toast("Shift deleted"); loadTs(); load(); } catch (e) { $("#sErr").textContent = "Could not delete."; }
  };
}
async function download() {
  if (!A || !window.XL) return;
  const P = sumUp(), b = (v) => ({ v, b: true }), m = (v) => ({ v: v || 0, m: true }), name = (id) => (A.staff.find((x) => x.id === id) || { name: "(removed)" }).name;
  const sum = [[b(`Uncle Tenders timesheet · ${A.from} to ${A.to}`)], [], ["Employee", "Job", "Days", "Hours", "OT hours", "Rate", "Paid per", "Regular pay", "OT rate/h", "OT pay", "Estimated pay"].map(b),
    ...P.map((p) => [p.name, p.role || "", p.days, hrs(p.ms), hrs(p.ot), m(p.rate), p.rateType === "hour" ? "hour" : "day", m(p.base), m(p.otRate), m(p.otPay), m(p.pay)]),
    [b("Total"), "", "", b(hrs(P.reduce((a, p) => a + p.ms, 0))), b(hrs(P.reduce((a, p) => a + p.ot, 0))), "", "", { v: P.reduce((a, p) => a + p.base, 0), m: true, b: true }, "", { v: P.reduce((a, p) => a + p.otPay, 0), m: true, b: true }, { v: P.reduce((a, p) => a + p.pay, 0), m: true, b: true }], [],
    [`Estimate only. OT hours = time past ${(A.ot && A.ot.after) || 8} hours on one day, paid at the OT rate. Daily-paid: full day for 4+ hours, half day for 1-4 hours. Hourly: regular hours x rate. Holiday pay and deductions not included.`]];
  const sh = [["Date", "Employee", "Time in", "Time out", "Hours", "Note"].map(b), ...A.shifts.map((s) => [s.day, name(s.staff), clock(s.in), s.out ? clock(s.out) : "", s.out ? hrs(s.out - s.in) : "", s.out ? (s.edited ? "fixed by manager" : "") : "no time out yet"])];
  await XL.download(`uncle-tenders-timesheet-${A.from}-to-${A.to}.xlsx`, [{ name: "Summary", widths: [22, 14, 8, 9, 10, 11, 9, 13, 10, 12, 15], rows: sum }, { name: "Shifts", widths: [12, 22, 11, 11, 8, 18], rows: sh, freeze: 1 }]);
}
})();
