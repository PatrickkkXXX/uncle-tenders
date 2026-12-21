/* Shared by the customer menu (/) and the kitchen view (/kitchen/). Menu data lives in /menu.json. */
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const peso = (n) => "₱" + Number(n || 0).toLocaleString("en-PH");

  document.body.insertAdjacentHTML("afterbegin", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="gT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a"/><stop offset=".55" stop-color="#e99a2c"/><stop offset="1" stop-color="#b8631a"/></linearGradient>
<linearGradient id="gB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e8352b"/><stop offset="1" stop-color="#b31a12"/></linearGradient>
<linearGradient id="gF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe07a"/><stop offset="1" stop-color="#eaa928"/></linearGradient>
<linearGradient id="gM" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc248"/><stop offset="1" stop-color="#e2861c"/></linearGradient>
<g id="td"><path d="M-17-2C-16-9-4-10 4-8C12-7 18-4 17 2C16 8 6 9-3 8C-12 8-18 5-17-2Z" fill="url(#gT)" stroke="#8a4a0e" stroke-width=".9"/><path d="M-12-4C-5-7 5-6 12-3" stroke="#fff0c4" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".75"/><circle cx="-7" cy="2" r="1.3" fill="#a3560f"/><circle cx="3" cy="4" r="1.1" fill="#a3560f"/><circle cx="10" cy="0" r="1.2" fill="#a3560f"/></g>
<g id="fry"><rect x="-2.4" y="-26" width="4.8" height="30" rx="1.6" fill="url(#gF)" stroke="#c48a16" stroke-width=".6"/></g>
<g id="cup"><path d="M-11-5L11-5L8.5 7Q0 10-8.5 7Z" fill="#fff" stroke="#cfc3bc" stroke-width=".8"/><ellipse cx="0" cy="-5" rx="11" ry="3.6" fill="currentColor" stroke="#cfc3bc" stroke-width=".6"/></g>
<g id="churro"><rect x="-30" y="-4.5" width="60" height="9" rx="4.5" fill="#d48a2e" stroke="#8f4f14" stroke-width=".8"/><path d="M-26-1.5H26M-26 1.5H26" stroke="#a8601a" stroke-width="1"/></g>
</defs></svg>`);

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const T = (x, y, a, s = 1) => `<use href="#td" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)}) scale(${s})"/>`;
  const shadow = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#000" opacity=".14"/>`;
  function pile(n, cx, cy, w, s) { seed = n * 31 + 7; let o = ""; const rows = n > 6 ? 3 : n > 3 ? 2 : 1, per = Math.ceil(n / rows); let k = 0; for (let r = 0; r < rows; r++) for (let i = 0; i < per && k < n; i++, k++) { const x = cx - w / 2 + (i + 0.5) * (w / per) + (rnd() - 0.5) * 6, y = cy - r * 11 * s + (rnd() - 0.5) * 4; o += T(x, y, (rnd() - 0.5) * 50, s); } return o; }
  function draw(a) {
    a = a || {}; let g = "";
    if (a.k === "meal") g = shadow(80, 84, 62, 10) + `<ellipse cx="80" cy="74" rx="64" ry="20" fill="#fff" stroke="#e2d6cf"/><path d="M28 72Q30 50 48 50Q66 50 66 72Z" fill="#fff" stroke="#e3dcd6"/>` + pile(a.t, 102, 70, 52, 0.95) + `<use href="#cup" transform="translate(132 58)" style="color:#f4ecd2"/>`;
    else if (a.k === "box") g = shadow(80, 96, 58, 7) + (a.mac ? `<ellipse cx="118" cy="86" rx="24" ry="9" fill="#a85314"/><ellipse cx="118" cy="82" rx="22" ry="8" fill="url(#gM)"/>` : "") + (a.fries ? [0, 1, 2, 3, 4, 5].map((i) => `<use href="#fry" transform="translate(${34 + i * 5} 62) rotate(${-14 + i * 6})"/>`).join("") : "") + `<path d="M40 56H${a.mac ? 104 : 120}L${a.mac ? 100 : 115} 94H45Z" fill="url(#gB)"/><path d="M40 56H${a.mac ? 104 : 120}" stroke="#fff" stroke-width="2"/><text x="${a.mac ? 72 : 80}" y="80" text-anchor="middle" font-family="Archivo Black" font-size="11" fill="#fff">UT</text>` + pile(Math.min(a.t, 9), a.mac ? 72 : 80, 50, a.mac ? 58 : 72, a.t > 5 ? 0.85 : 0.95) + (a.cups ? `<use href="#cup" transform="translate(28 86)" style="color:#f7c23a"/><use href="#cup" transform="translate(134 86)" style="color:#f4ecd2"/>` : "");
    else if (a.k === "big") g = shadow(80, 96, 70, 6) + `<path d="M14 54H146L140 96H20Z" fill="url(#gB)"/><path d="M14 54H146" stroke="#fff" stroke-width="2"/><text x="80" y="82" text-anchor="middle" font-family="Archivo Black" font-size="14" fill="#fff">BARKADA</text>` + pile(14, 80, 48, 118, 0.85) + [["#f4ecd2", 24], ["#f7c23a", 52], ["#e0a325", 108], ["#eef0e4", 136]].map(([c, x]) => `<use href="#cup" transform="translate(${x} 97) scale(.8)" style="color:${c}"/>`).join("");
    else if (a.k === "fries") g = shadow(80, 95, 34, 6) + [...Array(9)].map((_, i) => `<use href="#fry" transform="translate(${60 + i * 5} ${58 - (i % 3) * 3}) rotate(${-18 + i * 4.5})"/>`).join("") + `<path d="M54 52H106L100 94H60Z" fill="url(#gB)"/><path d="M60 52Q80 64 100 52" fill="none" stroke="#fff" stroke-width="2"/>` + (a.cajun ? `<g fill="#b4381a">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${62 + i * 6}" cy="${36 + (i % 3) * 5}" r="1.4"/>`).join("")}</g>` : "") + (a.animal ? `<path d="M58 40Q66 30 74 40T90 40T104 38" fill="none" stroke="#ffd23a" stroke-width="5" stroke-linecap="round"/><path d="M60 46Q70 38 80 46T100 44" fill="none" stroke="#f1e6d8" stroke-width="2.4" stroke-linecap="round"/>` : "");
    else if (a.k === "churros") g = shadow(80, 90, 56, 7) + [0, 1, 2, 3].map((i) => `<use href="#churro" transform="translate(${68 + i * 4} ${40 + i * 12}) rotate(-12)"/>`).join("") + `<use href="#cup" transform="translate(128 80) scale(1.2)" style="color:#4a2614"/>`;
    else if (a.k === "mac") g = shadow(80, 88, 50, 8) + `<ellipse cx="80" cy="74" rx="50" ry="17" fill="#a85314"/><ellipse cx="80" cy="68" rx="46" ry="15" fill="url(#gM)"/><g fill="#c0651a">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="${50 + i * 8.5}" cy="${64 + (i % 3) * 4}" r="2"/>`).join("")}</g>`;
    else if (a.k === "dip") g = shadow(80, 92, 40, 6) + `<g transform="translate(80 66) scale(2.6)" style="color:#e0a325"><use href="#cup"/></g><g transform="translate(52 80) scale(1.4)" style="color:#eef0e4"><use href="#cup"/></g><g transform="translate(108 80) scale(1.4)" style="color:#f08a4b"><use href="#cup"/></g>`;
    else if (a.k === "rice") g = shadow(80, 90, 36, 6) + `<path d="M46 58H114Q112 88 80 88Q48 88 46 58Z" fill="#fff" stroke="#e2d6cf"/><path d="M50 58Q52 34 80 34Q108 34 110 58Z" fill="#fbf8f4" stroke="#e8e0da"/><path d="M48 66H112" stroke="#d1221a" stroke-width="3"/>`;
    else if (a.k === "bottle") g = shadow(80, 96, 22, 4) + `<g transform="translate(80 94) scale(${a.big ? 1.05 : 0.85}) translate(-80 -94)"><path d="M73 14H87V24Q98 34 98 48V90Q98 94 94 94H66Q62 94 62 90V48Q62 34 73 24Z" fill="${esc(a.col)}" stroke="rgba(0,0,0,.25)"/><rect x="72" y="8" width="16" height="8" rx="2" fill="${esc(a.lab)}"/><rect x="62" y="54" width="36" height="20" fill="${esc(a.lab)}"/><path d="M68 34Q66 50 67 86" stroke="#fff" stroke-width="3" opacity=".35" fill="none" stroke-linecap="round"/></g>`;
    return `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${g}</svg>`;
  }
  function pic(m, photos) {
    const v = photos && photos[m.id];
    if (v) return `<img src="/api/photo/${encodeURIComponent(m.id)}?v=${encodeURIComponent(v)}" alt="" loading="lazy">`;
    if (m.img) return `<img src="${esc(m.img)}" alt="" loading="lazy">`;
    return draw(m.a);
  }

  async function api(path, { method = "GET", body, pass, headers: extra } = {}) {
    const headers = { "content-type": "application/json", ...(extra || {}) };
    if (pass) headers["x-owner-pass"] = pass;
    const r = await fetch("/api/" + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw Object.assign(new Error((j && j.error) || "HTTP " + r.status), { status: r.status, code: j && j.error });
    return j;
  }

  const mnl = () => { const p = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date()); const g = (t) => +p.find((x) => x.type === t).value; return g("hour") * 60 + g("minute"); };
  const fmt = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mi = m % 60; return `${h % 12 || 12}:${String(mi).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  const dayKey = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(t));
  const clock = (t) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(t));

  const UT = { esc, peso, draw, pic, api, mnl, fmt, dayKey, clock, menu: null, byId: {} };
  UT.load = async () => {
    let menu = null;
    try { const r = await fetch("/api/menu", { cache: "no-store" }); if (r.ok) menu = await r.json(); } catch (e) {}
    if (!menu || !menu.items) { const r = await fetch("/menu.json", { cache: "no-cache" }); menu = await r.json(); }
    UT.menu = menu;
    UT.byId = Object.fromEntries(UT.menu.items.map((m) => [m.id, m]));
    UT.dipColor = { Chocolate: "#4a2614", Caramel: "#c9781f" };
    UT.menu.dips.forEach(([n, c]) => (UT.dipColor[n] = c));
    const s = UT.menu.shop;
    UT.isOpen = () => { const n = mnl(); return s.closeMinutes > s.openMinutes ? n >= s.openMinutes && n < s.closeMinutes : n >= s.openMinutes || n < s.closeMinutes; }; /* also hours that run past midnight */
    return UT.menu;
  };
  window.UT = UT;
})();
