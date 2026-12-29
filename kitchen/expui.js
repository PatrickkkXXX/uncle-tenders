/* Shared pieces for adding an expense (owner Expenses tab and cashier Cash drawer):
   category buttons, supplier buttons with a "new supplier" box, receipt photo, and the receipt viewer. */
window.EXPUI = (() => {
const { esc } = UT;
const ST = {}; /* per form: { cat, sup, photo } kept across redraws */
const st = (p) => (ST[p] = ST[p] || { cat: "", sup: "", photo: "" });

/* shrink a camera photo so it uploads fast: longest side 1400px, JPEG, under ~850 KB */
function shrink(file) {
  return new Promise((ok, fail) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(u);
      let max = 1400, q = 0.72, out = "";
      for (let i = 0; i < 6; i++) {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q);
        if (out.length * 0.75 < 850000) return ok(out);
        max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.06);
      }
      ok(out);
    };
    img.onerror = () => { URL.revokeObjectURL(u); fail(new Error("bad image")); };
    img.src = u;
  });
}

/* the form fields: category, supplier, receipt photo */
function fields(p, cats, sups, defCat) {
  const s = st(p);
  if (!cats.includes(s.cat)) s.cat = cats.includes(defCat) ? defCat : cats[0];
  const known = sups.find((x) => x.toLowerCase() === (s.sup || "").toLowerCase());
  return `
  <div class="f xpick"><label>Category</label><div class="chips" data-cats="${p}">${cats.map((c) => `<button type="button" class="chip" data-v="${esc(c)}" aria-pressed="${c === s.cat}">${esc(c)}</button>`).join("")}</div></div>
  <div class="f xpick"><label>Supplier / store <small class="backend">optional</small></label>
    <div class="chips" data-sups="${p}">${sups.map((c) => `<button type="button" class="chip" data-v="${esc(c)}" aria-pressed="${c === known}">${esc(c)}</button>`).join("")}</div>
    <input type="text" id="${p}SupNew" maxlength="40" placeholder="New supplier? Type the name" value="${known ? "" : esc(s.sup || "")}" style="margin-top:8px"></div>
  <div class="f xpick"><label>Receipt photo <small class="backend">optional</small></label>
    <div class="xrc" id="${p}Rc">${s.photo ? `<img src="${s.photo}" alt="Receipt preview"><button type="button" class="linkb" data-rcdel>Remove photo</button>` : ""}
    <button type="button" class="btn ghost sm" data-rcbtn>${s.photo ? "Retake photo" : "📷 Take photo of receipt"}</button>
    <input type="file" accept="image/*" capture="environment" hidden data-rcin></div></div>`;
}
function wire(root, p, toast) {
  const s = st(p), q = (x) => root.querySelector(x);
  const cb = q(`[data-cats="${p}"]`), sb = q(`[data-sups="${p}"]`), nw = q(`#${p}SupNew`);
  if (!cb) return;
  cb.onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; s.cat = b.dataset.v; cb.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", x === b)); };
  sb.onclick = (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    const on = b.getAttribute("aria-pressed") !== "true";
    sb.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", on && x === b));
    s.sup = on ? b.dataset.v : ""; nw.value = "";
  };
  nw.oninput = () => { s.sup = nw.value.trim(); if (s.sup) sb.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", "false")); };
  wireRc(root, p, toast);
}
function redrawRc(root, p, toast) {
  const s = st(p), rc = root.querySelector(`#${p}Rc`);
  rc.innerHTML = `${s.photo ? `<img src="${s.photo}" alt="Receipt preview"><button type="button" class="linkb" data-rcdel>Remove photo</button>` : ""}
    <button type="button" class="btn ghost sm" data-rcbtn>${s.photo ? "Retake photo" : "📷 Take photo of receipt"}</button>
    <input type="file" accept="image/*" capture="environment" hidden data-rcin>`;
  wireRc(root, p, toast);
}
function wireRc(root, p, toast) {
  const s = st(p), rc = root.querySelector(`#${p}Rc`);
  const inp = rc.querySelector("[data-rcin]");
  rc.querySelector("[data-rcbtn]").onclick = () => inp.click();
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; try { s.photo = await shrink(f); } catch (e) { toast("Couldn't read that photo. Try again."); return; } redrawRc(root, p, toast); };
  const del = rc.querySelector("[data-rcdel]"); if (del) del.onclick = () => { s.photo = ""; redrawRc(root, p, toast); };
}
const read = (p) => { const s = st(p); return { cat: s.cat, sup: (s.sup || "").trim(), photo: s.photo || undefined }; };
const reset = (p) => { const s = st(p); s.sup = ""; s.photo = ""; };

/* open a saved receipt (needs the passcode header, so it's fetched, not linked) */
async function show(path, K, title) {
  const M = document.getElementById("smodal"), B = document.getElementById("smbox"); if (!M) return;
  B.innerHTML = `<h3 style="margin-top:0">${esc(title || "Receipt")}</h3><div class="xrcview"><span class="backend">Loading…</span></div><div style="margin-top:12px;text-align:right"><button class="btn" type="button" data-close>Close</button></div>`;
  M.hidden = false;
  const close = () => { M.hidden = true; B.innerHTML = ""; M.onclick = null; };
  B.querySelector("[data-close]").onclick = close; M.onclick = (e) => { if (e.target === M) close(); };
  try {
    const r = await fetch(`/api/${path}`, { headers: { "x-owner-pass": K.pass } }); if (!r.ok) throw 0;
    const u = URL.createObjectURL(await r.blob()), box = B.querySelector(".xrcview");
    if (box) box.innerHTML = `<img src="${u}" alt="Receipt photo">`;
  } catch (e) { const box = B.querySelector(".xrcview"); if (box) box.innerHTML = '<p class="backend">Could not load the photo.</p>'; }
}
return { fields, wire, read, reset, shrink, show };
})();
