/* Cash declaration tab (cashier and owner pages): each staff member declares the personal money
   they carry at the start or end of their shift, signs with their time-clock PIN, and can add a photo. */
(() => {
const { esc } = UT;
const $ = (s) => document.querySelector(s);
const ROLE = document.body.dataset.role || "owner";
let K = null, D = null, DAY = "", PICK = null, KIND = "", PHOTO = "", RAW = null, busy = false;
const URLS = {};
const BILLS = [1000, 500, 200, 100, 50, 20, 10, 5, 1];
const pesoC = (n) => "₱" + Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const fmtDT = (t) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t));
const tm = (t) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(t));
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "long", day: "numeric", timeZone: "UTC" });
const hourNow = () => +new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date());

document.addEventListener("kitchen-ready", () => { K = window.KITCHEN; const v = $("#declView"); if (v && !v.hidden) load(); });
document.addEventListener("tab-declare", () => { if (K) load(); });

async function load(day) {
  if (!K || !$("#declBody")) return;
  if (day !== undefined) DAY = day;
  try { D = await K.call(`admin/declare${DAY ? `?day=${DAY}` : ""}`); DAY = D.day; if (!KIND) KIND = hourNow() < 15 ? "start" : "end"; draw(); }
  catch (e) { $("#declBody").innerHTML = '<p class="backend">Could not load the declarations. Check the internet and try again.</p>'; }
}
function form() {
  if (D.day !== D.today) return "";
  const who = PICK ? D.staff.find((x) => x.id === PICK) : null;
  return `<section class="panel dform"><h3>New declaration</h3>
    <div class="f"><label>Who is declaring?</label>${D.staff.length ? `<div class="dwho">${D.staff.map((x) => `<button type="button" class="chip" data-who="${esc(x.id)}" aria-pressed="${PICK === x.id}">${esc(x.name)}</button>`).join("")}</div>`
      : `<input id="dName" type="text" maxlength="40" placeholder="Staff name"><small class="backend">Tip: add your employees in Time clock (owner page → Staff) so each person signs with their own PIN.</small>`}</div>
    <div class="f"><label>When</label><div class="seg" style="margin:0"><button type="button" data-kind="start" aria-pressed="${KIND === "start"}">Start of shift</button><button type="button" data-kind="end" aria-pressed="${KIND === "end"}">End of shift</button></div></div>
    <div class="f"><label for="dAmt">Personal money on hand (₱)</label><input id="dAmt" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0 if none"></div>
    <details class="bills"><summary>Count by bills and coins</summary><div class="bgrid2">${BILLS.map((v) => `<label><span>₱${v}</span><input type="number" min="0" step="1" inputmode="numeric" data-dbill="${v}" placeholder="0"></label>`).join("")}</div></details>
    <div class="f"><label>Photo <small class="backend">the staff member holding the money</small></label>
      <div class="dphoto">${PHOTO ? `<img src="${PHOTO}" alt="Photo preview">` : '<span class="backend">No photo yet</span>'}</div>
      <button type="button" class="btn ghost sm" id="dCamBtn">${PHOTO ? "Retake photo" : "Take photo"}</button><input id="dCam" type="file" accept="image/*" capture="user" hidden></div>
    <div class="f"><label for="dNote">Note <small class="backend">optional</small></label><input id="dNote" type="text" maxlength="120" placeholder="e.g. bus fare only"></div>
    ${who && who.hasPin ? `<div class="f"><label for="dPin">${esc(who.name)}'s PIN</label><input id="dPin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="Same PIN as the time clock"></div>` : who ? '<p class="backend">This employee has no PIN yet. The owner can set one in Staff.</p>' : ""}
    <p class="perr" id="dErr"></p>
    <button class="btn" id="dSave" style="width:100%">Declare</button>
  </section>`;
}
function draw() {
  const d = D, live = d.list.filter((x) => !x.voided), total = (k) => live.filter((x) => x.kind === k).reduce((a, x) => a + x.amt, 0);
  $("#declBody").innerHTML = `
  <div class="ohead"><div><h1>Cash declaration</h1><div class="backend">${nice(d.day)}${d.day === d.today ? " · today" : ""}</div></div>
    ${ROLE === "owner" ? `<input type="date" id="declDay" value="${d.day}" max="${d.today}" aria-label="Day">` : ""}</div>
  <div class="dgrid">
    ${form()}
    <section class="panel"><h3>${d.day === d.today ? "Today's declarations" : "Declarations"} <small class="backend">${live.length}</small></h3>
      ${live.length ? `<p class="backend" style="margin-top:-4px">Start of shift: <b>${pesoC(total("start"))}</b> · End of shift: <b>${pesoC(total("end"))}</b></p>` : ""}
      ${d.list.length ? `<div class="dlist">${d.list.slice().reverse().map((x) => `<div class="drow ${x.voided ? "void" : ""}">
        <button type="button" class="dthumb" ${x.photo ? `data-photo="${esc(x.id)}"` : "disabled"} aria-label="${x.photo ? "Open photo" : "No photo"}">${x.photo ? '<span class="backend">Loading…</span>' : '<span class="backend">No photo</span>'}</button>
        <div class="dinfo"><b>${esc(x.name)}</b> <span class="chipst ${x.kind === "start" ? "ok" : "low"}">${x.kind === "start" ? "Start of shift" : "End of shift"}</span>${x.pinOk ? ' <span class="chipst ok">PIN ✓</span>' : ""}
          <div class="damt">${pesoC(x.amt)}</div>
          <small class="backend">${fmtDT(x.at)}${x.note ? ` · ${esc(x.note)}` : ""}</small>
          ${x.voided ? `<small class="dvoid">Removed ${fmtDT(x.voided.at)}${x.voided.reason ? `: ${esc(x.voided.reason)}` : ""}</small>` : ROLE === "owner" ? `<div><button class="linkb" data-dvoid="${esc(x.id)}">Remove</button></div>` : ""}</div>
      </div>`).join("")}</div>` : '<p class="backend">No declarations yet.</p>'}
    </section>
  </div>
  <p class="backend">Date and time come from the server, not the device. Photos are only visible on the cashier and owner pages. Let your staff know they're being taken.</p>`;
  wire(); photos();
}
async function photos() {
  for (const el of document.querySelectorAll("#declBody [data-photo]")) {
    const id = el.dataset.photo, k = `${D.day}/${id}`;
    try {
      if (!URLS[k]) { const r = await fetch(`/api/admin/declare/photo?day=${D.day}&id=${encodeURIComponent(id)}`, { headers: { "x-owner-pass": K.pass }, cache: "no-store" }); if (!r.ok) throw 0; URLS[k] = URL.createObjectURL(await r.blob()); }
      el.innerHTML = `<img src="${URLS[k]}" alt="Declaration photo">`;
    } catch (e) { el.innerHTML = '<span class="backend">Photo unavailable</span>'; }
  }
}
/* live camera in the page: the browser asks for permission once, then shows the camera */
let STREAM = null, FACING = "user";
const stopCam = () => { if (STREAM) STREAM.getTracks().forEach((t) => t.stop()); STREAM = null; };
async function openCamera(onShot) {
  const M = $("#smodal"), B = $("#smbox");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return $("#dCam").click(); /* older browser: use the device's own camera or files */
  B.innerHTML = `<h2 style="margin-top:0">Take photo</h2><p class="backend" style="margin-top:-6px">Hold the money where the camera can see it.</p>
    <div class="camwrap"><video id="camV" autoplay playsinline muted></video><p class="backend" id="camMsg">Starting the camera… If the browser asks, tap <b>Allow</b>.</p></div>
    <div class="camact"><button class="btn ghost" id="camCancel" type="button">Cancel</button><button class="btn ghost" id="camFlip" type="button">Switch camera</button><button class="btn" id="camShot" type="button" disabled>Capture</button></div>`;
  M.hidden = false;
  const close = () => { stopCam(); M.hidden = true; };
  const mo = new MutationObserver(() => { if (M.hidden) { stopCam(); mo.disconnect(); } }); mo.observe(M, { attributes: true, attributeFilter: ["hidden"] }); /* camera turns off however the window closes */
  $("#camCancel").onclick = close;
  const start = async () => {
    stopCam(); $("#camShot").disabled = true;
    try {
      STREAM = await navigator.mediaDevices.getUserMedia({ video: { facingMode: FACING, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      const v = $("#camV"); v.srcObject = STREAM; v.classList.toggle("mirror", FACING === "user"); await v.play().catch(() => {});
      $("#camMsg").textContent = ""; $("#camShot").disabled = false;
    } catch (e) {
      const blocked = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
      $("#camMsg").innerHTML = blocked ? "The camera is blocked for this page. Allow it in the browser's site settings (the camera or lock icon next to the address), then try again." : "Couldn't start the camera on this device.";
      $("#camShot").textContent = "Use the device camera instead"; $("#camShot").disabled = false; $("#camShot").onclick = () => { close(); $("#dCam").click(); };
    }
  };
  $("#camFlip").onclick = () => { FACING = FACING === "user" ? "environment" : "user"; start(); };
  $("#camShot").onclick = () => {
    const v = $("#camV"); if (!v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0);
    c.toBlob((b) => { close(); if (b) onShot(b); }, "image/jpeg", 0.9);
  };
  await start();
}
/* photo: shrink it and stamp name, amount, date and time on it */
function stampPhoto(file, label) {
  return new Promise((ok, fail) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const max = 900, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d"); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      const fs = Math.max(16, Math.round(c.width / 28)), pad = Math.round(fs * 0.6), lines = label.split("\n"), h = lines.length * fs * 1.25 + pad * 2;
      g.fillStyle = "rgba(0,0,0,.62)"; g.fillRect(0, c.height - h, c.width, h);
      g.fillStyle = "#fff"; g.font = `700 ${fs}px system-ui, sans-serif`; g.textBaseline = "top";
      lines.forEach((t, i) => g.fillText(t, pad, c.height - h + pad + i * fs * 1.25));
      ok(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(u); fail(new Error("bad image")); };
    img.src = u;
  });
}
function wire() {
  const day = $("#declDay"); if (day) day.onchange = () => load(day.value);
  const keep = () => ({ amt: ($("#dAmt") || {}).value || "", note: ($("#dNote") || {}).value || "", name: ($("#dName") || {}).value || "" });
  const restore = (k) => { if ($("#dAmt")) $("#dAmt").value = k.amt; if ($("#dNote")) $("#dNote").value = k.note; if ($("#dName")) $("#dName").value = k.name; };
  document.querySelectorAll("#declBody [data-who]").forEach((b) => (b.onclick = () => { const k = keep(); PICK = b.dataset.who; draw(); restore(k); }));
  document.querySelectorAll("#declBody [data-kind]").forEach((b) => (b.onclick = () => { const k = keep(); KIND = b.dataset.kind; draw(); restore(k); }));
  document.querySelectorAll("#declBody [data-dbill]").forEach((i) => (i.oninput = () => { const t = [...document.querySelectorAll("#declBody [data-dbill]")].reduce((a, x) => a + (+x.value || 0) * +x.dataset.dbill, 0); $("#dAmt").value = t || ""; }));
  const setShot = (f) => { const k = keep(); if (PHOTO) URL.revokeObjectURL(PHOTO); RAW = f; PHOTO = URL.createObjectURL(f); draw(); restore(k); };
  const cb = $("#dCamBtn"); if (cb) cb.onclick = () => openCamera(setShot);
  const cam = $("#dCam"); if (cam) cam.onchange = async () => {
    const f = cam.files[0]; if (!f) return; const k = keep();
    if (PHOTO) URL.revokeObjectURL(PHOTO); RAW = f; PHOTO = URL.createObjectURL(f); draw(); restore(k); /* name, amount, date and time are printed on it when saving */
  };
  const sv = $("#dSave"); if (sv) sv.onclick = async () => {
    if (busy) return;
    const amt = $("#dAmt").value, err = $("#dErr");
    if (!PICK && D.staff.length) return (err.textContent = "Tap who is declaring.");
    if (!PICK && !($("#dName").value || "").trim()) return (err.textContent = "Type the staff name.");
    if (amt === "") return (err.textContent = "Type the amount, or 0 if none.");
    if (!RAW && sv.dataset.nophoto !== "1") { sv.dataset.nophoto = "1"; sv.textContent = "Declare without a photo"; err.textContent = "No photo yet. Take one for proof, or tap again to continue without."; return; }
    busy = true; sv.disabled = true; err.textContent = "Saving…";
    try {
      const who = PICK ? (D.staff.find((x) => x.id === PICK) || {}).name : $("#dName").value.trim();
      const photo = RAW ? await stampPhoto(RAW, `${who} · ${pesoC(amt)} personal money\n${KIND === "end" ? "End" : "Start"} of shift · ${fmtDT(Date.now())}`) : "";
      await K.call("admin/declare", { method: "POST", body: { staffId: PICK || "", name: PICK ? "" : who, amt, kind: KIND, note: $("#dNote").value.trim(), pin: ($("#dPin") || {}).value || "", photo } });
      K.toast("Declaration saved"); PICK = null; if (PHOTO) URL.revokeObjectURL(PHOTO); PHOTO = ""; RAW = null; await load();
    } catch (e) {
      err.textContent = { pin: "Wrong PIN. Try again.", locked: "Too many wrong PINs. Wait 2 minutes.", amount: "Check the amount.", too_big: "The photo is too big. Retake it.", day: "Declarations can only be added for today." }[e.code] || "Couldn't save. Try again.";
      sv.disabled = false;
    } finally { busy = false; }
  };
  document.querySelectorAll("#declBody [data-photo]").forEach((b) => (b.onclick = () => { const src = URLS[`${D.day}/${b.dataset.photo}`]; if (!src) return; const M = $("#smodal"), B = $("#smbox"); B.innerHTML = `<img src="${src}" alt="Declaration photo" style="width:100%;border-radius:12px"><div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn" id="dClose">Close</button></div>`; M.hidden = false; $("#dClose").onclick = () => (M.hidden = true); }));
  document.querySelectorAll("#declBody [data-dvoid]").forEach((b) => (b.onclick = async () => {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; }
    try { await K.call(`admin/declare/${b.dataset.dvoid}?day=${D.day}&reason=${encodeURIComponent("Removed by owner")}`, { method: "DELETE" }); K.toast("Removed"); load(); } catch (e) { K.toast("Couldn't remove"); }
  }));
}
})();
