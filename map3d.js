/* Find us: 3D map with an animated route preview, turn-by-turn steps, ETA and a live guide.
   Map: MapLibre (open source) with OpenFreeMap tiles. Routes: OpenStreetMap routing (FOSSGIS). No API keys.
   If 3D can't load (old phone, no WebGL, blocked network) the Google Maps embed is shown instead. */
(() => {
  const box = document.querySelector(".mapbox");
  if (!box) return;
  const ML = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl";
  const STYLE = "https://tiles.openfreemap.org/styles/liberty";
  const ROUTER = { car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/", foot: "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" };
  const $ = (s) => document.querySelector(s);
  const TL = () => window.LANG === "tl";
  const F = () => window.FINDUS || { pin: "17.3662888,120.4825097", mode: "driving" };
  let map = null, DEST = null, R = null, anim = null, orbitOn = false, live = null, wake = null;
  let carMk = null, userMk = null, started = false, ready = false;

  /* ---------- loading ---------- */
  const webgl = () => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch (e) { return false; } };
  function fallback() {
    if (ready) return;
    box.classList.add("nomap3d");
    const f = $("#mapFrame"); if (f && f.dataset.src && !f.getAttribute("src")) f.setAttribute("src", f.dataset.src);
    window.MAP3D = null;
  }
  function load() {
    if (started) return; started = true;
    if (!webgl()) return fallback();
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = ML + ".css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = ML + ".js"; js.onload = init; js.onerror = fallback; document.head.appendChild(js);
    setTimeout(() => { if (!ready) fallback(); }, 15000); /* only if the 3D map never finished loading */
  }
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: "600px" });
    io.observe(box);
  } else load();

  /* ---------- helpers ---------- */
  const toRad = (d) => (d * Math.PI) / 180, toDeg = (r) => (r * 180) / Math.PI;
  const hav = (a, b) => { const R0 = 6371000, dLat = toRad(b[1] - a[1]), dLng = toRad(b[0] - a[0]); const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2; return 2 * R0 * Math.asin(Math.sqrt(h)); };
  const brg = (a, b) => { const y = Math.sin(toRad(b[0] - a[0])) * Math.cos(toRad(b[1])), x = Math.cos(toRad(a[1])) * Math.sin(toRad(b[1])) - Math.sin(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.cos(toRad(b[0] - a[0])); return (toDeg(Math.atan2(y, x)) + 360) % 360; };
  const lerpAng = (a, b, t) => { const d = ((b - a + 540) % 360) - 180; return (a + d * t + 360) % 360; };
  const km = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
  const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} hr ${r} min` : `${h} hr`; };
  const clock = (t) => new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(t));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const msg = (t) => { const m = $("#routeMsg"); if (m) m.textContent = t; };

  /* turn arrow icons */
  const ROT = { left: -90, right: 90, "slight left": -45, "slight right": 45, "sharp left": -135, "sharp right": 135, straight: 0 };
  function icon(st) {
    if (st.type === "arrive") return '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
    if (st.type === "depart") return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="3"/></svg>';
    if (st.mod === "uturn") return '<svg viewBox="0 0 24 24"><path d="M8 20V9a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M12.5 11l3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (/roundabout|rotary/.test(st.type)) return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 22v-5M17 12h5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    const r = ROT[st.mod] ?? 0;
    return `<svg viewBox="0 0 24 24" style="transform:rotate(${r}deg)"><path d="M12 21V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  /* plain-language instruction from an OSRM step */
  function say(st) {
    const tl = TL(), on = st.name ? (tl ? ` sa ${st.name}` : ` onto ${st.name}`) : "";
    const M = tl
      ? { left: "Kumaliwa", right: "Kumanan", "slight left": "Bahagyang kumaliwa", "slight right": "Bahagyang kumanan", "sharp left": "Kumaliwa nang matalim", "sharp right": "Kumanan nang matalim", straight: "Dumiretso", uturn: "Mag-U-turn" }
      : { left: "Turn left", right: "Turn right", "slight left": "Keep slightly left", "slight right": "Keep slightly right", "sharp left": "Turn sharp left", "sharp right": "Turn sharp right", straight: "Go straight", uturn: "Make a U-turn" };
    if (st.type === "depart") return tl ? `Umalis${st.name ? ` sa ${st.name}` : ""}` : `Start${st.name ? ` on ${st.name}` : ""}`;
    if (st.type === "arrive") return tl ? "Nandito na ang Uncle Tenders" : "Arrive at Uncle Tenders";
    if (/roundabout|rotary/.test(st.type)) return tl ? `Sa rotonda, lumabas sa exit ${st.exit || 1}${on}` : `At the roundabout, take exit ${st.exit || 1}${on}`;
    if (st.type === "new name" || (st.type === "continue" && (!st.mod || st.mod === "straight"))) return tl ? `Magpatuloy${on}` : `Continue${on}`;
    const verb = M[st.mod] || (tl ? "Magpatuloy" : "Continue");
    return verb + on;
  }

  /* ---------- route effects ---------- */
  /* red to gold along the route; everything after "upto" is hidden, which lets the line draw itself on */
  function grad(upto) {
    if (upto >= 1) return ["interpolate", ["linear"], ["line-progress"], 0, "#c6001f", 0.6, "#ff5a1f", 1, "#feb80b"];
    const u = Math.max(0.0001, upto);
    return ["interpolate", ["linear"], ["line-progress"], 0, "#c6001f", u * 0.6, "#ff5a1f", u, "#feb80b", Math.min(1, u + 0.0001), "rgba(0,0,0,0)", 1, "rgba(0,0,0,0)"];
  }
  /* white dashes that keep flowing towards the shop */
  const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let dashI = 0, dashT = 0;
  function flow(now = 0) {
    if (!map) return;
    if (now - dashT > 55 && map.getLayer("route-flow")) { dashT = now; dashI = (dashI + 1) % DASH.length; map.setPaintProperty("route-flow", "line-dasharray", DASH[dashI]); }
    requestAnimationFrame(flow);
  }
  /* ripple rings around the shop */
  function rings(now = 0) {
    if (!map || !map.getLayer("rings")) return;
    const t = (now % 2400) / 2400;
    map.setPaintProperty("rings", "circle-radius", 8 + t * 70);
    map.setPaintProperty("rings", "circle-stroke-opacity", 0.7 * (1 - t));
    requestAnimationFrame(rings);
  }
  const VEH = {
    car: '<svg viewBox="0 0 40 40"><rect x="12" y="5" width="16" height="30" rx="6" fill="#c6001f" stroke="#fff" stroke-width="2"/><rect x="14.5" y="10" width="11" height="6" rx="2" fill="#bfe3ff"/><rect x="14.5" y="25" width="11" height="4" rx="1.5" fill="#bfe3ff"/><circle cx="15" cy="6.5" r="1.3" fill="#fff6a0"/><circle cx="25" cy="6.5" r="1.3" fill="#fff6a0"/></svg>',
    moto: '<svg viewBox="0 0 40 40"><rect x="17" y="3" width="6" height="9" rx="3" fill="#2a1510"/><rect x="16" y="11" width="8" height="18" rx="4" fill="#c6001f" stroke="#fff" stroke-width="2"/><rect x="12" y="12" width="16" height="3" rx="1.5" fill="#2a1510"/><circle cx="20" cy="20" r="4.2" fill="#feec0b" stroke="#fff" stroke-width="1.5"/><rect x="17" y="28" width="6" height="9" rx="3" fill="#2a1510"/></svg>',
    walk: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="11" fill="#c6001f" stroke="#fff" stroke-width="3"/><path d="M20 6l6 9h-12z" fill="#c6001f" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="20" r="4" fill="#feec0b"/></svg>',
  };
  const vehOf = (mode) => (mode === "walking" ? "walk" : mode === "two-wheeler" ? "moto" : "car");
  let turnMks = [];
  function turnMarkers() {
    turnMks.forEach((m) => m.remove()); turnMks = [];
    R.steps.forEach((st, i) => {
      if (st.type === "depart" || st.type === "arrive") return;
      const el = document.createElement("div"); el.className = "tmk"; el.style.animationDelay = `${0.25 + i * 0.12}s`;
      el.innerHTML = `<span class="ic">${icon(st)}</span><i>${turnMks.length + 1}</i><em class="call"></em>`;
      el.addEventListener("click", (e) => { e.stopPropagation(); const li = document.querySelector(`#routeSteps li[data-i="${i}"]`); if (li) li.click(); });
      turnMks.push(new maplibregl.Marker({ element: el }).setLngLat(st.loc).addTo(map)); turnMks[turnMks.length - 1].stepI = i;
    });
  }
  function markTurns(k, d) {
    turnMks.forEach((m) => {
      const el = m.getElement(), i = m.stepI, st = R.steps[i];
      const next = i === Math.min(k + 1, R.steps.length - 1), past = i <= k && !next;
      el.classList.toggle("next", next); el.classList.toggle("past", past);
      if (next) el.querySelector(".call").textContent = `${say(st).split(/ onto | sa /)[0]} · ${km(Math.max(0, st.start - d))}`;
    });
  }
  function drawOn(ms) {
    return new Promise((done) => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { map.setPaintProperty("route-line", "line-gradient", grad(1)); return done(); }
      const t0 = performance.now(), ease = (x) => 1 - Math.pow(1 - x, 3);
      map.setPaintProperty("route-flow", "line-opacity", 0); map.setPaintProperty("route-glow", "line-opacity", 0);
      const step = (now) => {
        const x = Math.min(1, (now - t0) / ms);
        map.setPaintProperty("route-line", "line-gradient", grad(ease(x)));
        map.setPaintProperty("route-glow", "line-opacity", 0.55 * x);
        if (x < 1) requestAnimationFrame(step); else { map.setPaintProperty("route-flow", "line-opacity", 0.95); done(); }
      };
      requestAnimationFrame(step);
    });
  }
  function burst() {
    const el = document.querySelector(".utpin"); if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 18; i++) {
      const p = document.createElement("span"); p.className = "mpop" + (i % 3 ? "" : " big"); el.appendChild(p);
      const a = (Math.PI * 2 * i) / 18, dd = 60 + Math.random() * 60;
      p.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * dd}px),calc(-50% + ${Math.sin(a) * dd - 40}px)) scale(1) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(calc(-50% + ${Math.cos(a) * dd * 1.2}px),calc(-50% + ${Math.sin(a) * dd + 10}px)) scale(.6)`, opacity: 0 }], { duration: 1300, easing: "cubic-bezier(.2,.7,.4,1)" }).onfinish = () => p.remove();
    }
  }

  /* ---------- map ---------- */
  function destMarker() {
    const el = document.createElement("div"); el.className = "utpin";
    el.innerHTML = '<span class="pulse"></span><span class="bub"><img src="/img/logo-stacked.png" alt=""></span><span class="tip"></span><b>Uncle Tenders</b>';
    return el;
  }
  function init() {
    try {
      const [lat, lng] = F().pin.split(",").map(Number); DEST = [lng, lat];
      const el = $("#map3d");
      map = new maplibregl.Map({ container: el, style: STYLE, center: DEST, zoom: 16.4, pitch: 62, bearing: -25, maxPitch: 75, attributionControl: { compact: true }, cooperativeGestures: matchMedia("(pointer: coarse)").matches });
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      new maplibregl.Marker({ element: destMarker(), anchor: "bottom" }).setLngLat(DEST).addTo(map);
      map.on("error", (e) => console.warn("map", e && e.error));
      map.on("load", () => {
        ready = true; box.classList.add("map3d-on");
        ["route-all-case", "route-all", "route-done"].forEach(() => {});
        const EMPTY = { type: "FeatureCollection", features: [] }, RL = { "line-cap": "round", "line-join": "round" }, W = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 17, b];
        map.addSource("route", { type: "geojson", data: EMPTY, lineMetrics: true });
        map.addSource("done", { type: "geojson", data: EMPTY });
        map.addSource("rings", { type: "geojson", data: { type: "Feature", geometry: { type: "Point", coordinates: DEST } } });
        map.addLayer({ id: "rings", type: "circle", source: "rings", paint: { "circle-radius": 0, "circle-color": "rgba(198,0,31,0)", "circle-stroke-color": "#c6001f", "circle-stroke-width": 3, "circle-stroke-opacity": 0.6, "circle-pitch-alignment": "map" } });
        map.addLayer({ id: "route-glow", type: "line", source: "route", layout: RL, paint: { "line-color": "#ff3355", "line-blur": 8, "line-opacity": 0.55, "line-width": W(10, 30) } });
        map.addLayer({ id: "route-case", type: "line", source: "route", layout: RL, paint: { "line-color": "#ffffff", "line-width": W(7, 19) } });
        map.addLayer({ id: "route-line", type: "line", source: "route", layout: RL, paint: { "line-width": W(4.5, 13), "line-gradient": grad(0) } });
        map.addLayer({ id: "route-flow", type: "line", source: "route", layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-opacity": 0, "line-width": W(1.6, 4.5), "line-dasharray": [0, 4, 3] } });
        map.addLayer({ id: "route-done", type: "line", source: "done", layout: RL, paint: { "line-color": "#9a8f8c", "line-opacity": 0.85, "line-width": W(4.5, 13) } });
        flow(); rings();
        orbit(true);
        ["mousedown", "touchstart", "wheel"].forEach((ev) => map.getCanvasContainer().addEventListener(ev, () => orbit(false), { passive: true }));
        window.MAP3D = { ok: true, showRoute };
        const cta = document.getElementById("mCta"); if (cta) cta.onclick = () => { const b = document.getElementById("myRoute"); if (b) b.click(); else showRoute(); };
      });
    } catch (e) { console.error(e); fallback(); }
  }
  /* slow circle around the shop until someone touches the map */
  function orbit(on) {
    orbitOn = on && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!orbitOn) return;
    const spin = () => { if (!orbitOn || !map) return; map.rotateTo((map.getBearing() + 12) % 360, { duration: 4000, easing: (t) => t }); };
    map.off("moveend", map.__spin || (() => {})); map.__spin = () => orbitOn && !R && spin(); map.on("moveend", map.__spin); spin();
  }

  /* ---------- route ---------- */
  function where() {
    return new Promise((ok, no) => {
      if (!navigator.geolocation) return no({ code: 0 });
      navigator.geolocation.getCurrentPosition((p) => ok([p.coords.longitude, p.coords.latitude]), no, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
    });
  }
  async function fetchRoute(from, mode) {
    const foot = mode === "walking", url = `${foot ? ROUTER.foot : ROUTER.car}${from[0].toFixed(6)},${from[1].toFixed(6)};${DEST[0]},${DEST[1]}?overview=full&geometries=geojson&steps=true`;
    const r = await fetch(url); if (!r.ok) throw new Error("route " + r.status);
    const j = await r.json(); if (j.code !== "Ok" || !j.routes || !j.routes.length) throw new Error("noroute");
    const rt = j.routes[0], coords = rt.geometry.coordinates;
    const k = mode === "two-wheeler" ? 0.85 : mode === "transit" ? 1.35 : 1; /* motorbikes are a bit quicker; jeep/tricycle stops add time */
    const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + hav(coords[i - 1], coords[i]));
    let at = 0; const steps = [];
    for (const s of rt.legs[0].steps) {
      const m = s.maneuver || {};
      if (s.distance < 1 && m.type !== "arrive" && m.type !== "depart") { at += s.distance; continue; }
      steps.push({ type: m.type, mod: m.modifier, exit: m.exit, name: s.name || s.ref || "", loc: m.location, dist: s.distance, dur: s.duration * k, start: at });
      at += s.distance;
    }
    return { coords, cum, total: cum[cum.length - 1], dur: rt.duration * k, steps, mode, from };
  }
  function drawRoute() {
    map.getSource("route").setData({ type: "Feature", geometry: { type: "LineString", coordinates: R.coords } });
    map.getSource("done").setData({ type: "FeatureCollection", features: [] });
    if (!carMk) { const el = document.createElement("div"); el.className = "utcar"; carMk = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" }).setLngLat(R.coords[0]).addTo(map); }
    carMk.getElement().innerHTML = VEH[vehOf(R.mode)]; carMk.setLngLat(R.coords[0]);
    if (!userMk) { const el = document.createElement("div"); el.className = "utme"; el.innerHTML = `<i></i><b>${TL() ? "Ikaw" : "You"}</b>`; userMk = new maplibregl.Marker({ element: el }).setLngLat(R.from).addTo(map); } else userMk.setLngLat(R.from);
    turnMarkers(); renderSteps(); hud(0);
  }
  async function showRoute() {
    orbit(false); stopLive(); stopAnim();
    msg(TL() ? "Hinahanap kung nasaan ka…" : "Finding where you are…");
    let from;
    try { from = await where(); } catch (e) { msg(e && e.code === 1 ? (TL() ? "Naka-off ang location para sa page na ito. Payagan ito sa browser, o gamitin ang Direksyon sa Google Maps." : "Location is turned off for this page. Allow it in your browser, or use Directions in Google Maps.") : (TL() ? "Hindi mahanap ang location mo. Gamitin na lang ang Direksyon sa Google Maps." : "Couldn't find your location. Use Directions in Google Maps instead.")); return; }
    msg(TL() ? "Ginagawa ang daan…" : "Working out your route…");
    try { R = await fetchRoute(from, F().mode); }
    catch (e) { msg(TL() ? "Hindi makuha ang daan ngayon. Gamitin ang Direksyon sa Google Maps." : "Couldn't get a route right now. Use Directions in Google Maps."); return; }
    drawRoute();
    box.classList.add("routed");
    msg(F().mode === "transit" ? (TL() ? "Tantya para sa jeep o tricycle. Para sa ruta ng bus o jeep, gamitin ang Google Maps." : "Times are a rough guess for jeep or tricycle. For bus or jeep routes, use Google Maps.") : "");
    const b = new maplibregl.LngLatBounds(R.coords[0], R.coords[0]); R.coords.forEach((c) => b.extend(c));
    map.fitBounds(b, { padding: { top: 100, bottom: 150, left: 50, right: 50 }, pitch: 50, bearing: brg(R.coords[0], DEST) - 20, duration: 1500 });
    map.setPaintProperty("route-line", "line-gradient", grad(0));
    setTimeout(async () => { await drawOn(1800); setTimeout(play, 500); }, 1500);
    if (matchMedia("(max-width: 820px)").matches) box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- where along the route ---------- */
  function pointAt(d) {
    const { coords, cum } = R; d = Math.max(0, Math.min(R.total, d));
    let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    const seg = cum[hi] - cum[lo] || 1, t = (d - cum[lo]) / seg;
    return { p: [coords[lo][0] + (coords[hi][0] - coords[lo][0]) * t, coords[lo][1] + (coords[hi][1] - coords[lo][1]) * t], i: lo };
  }
  function stepIndex(d) { let k = 0; R.steps.forEach((s, i) => { if (s.start <= d + 1) k = i; }); return k; }
  function remainingTime(d) {
    const k = stepIndex(d), s = R.steps[k]; let t = s.dist ? s.dur * Math.max(0, 1 - (d - s.start) / s.dist) : 0;
    for (let i = k + 1; i < R.steps.length; i++) t += R.steps[i].dur; return t;
  }
  function hud(d) {
    const left = Math.max(0, R.total - d), t = remainingTime(d), k = stepIndex(d), next = R.steps[Math.min(k + 1, R.steps.length - 1)];
    const done = left < 25;
    $("#etaMin").textContent = done ? (TL() ? "Nandito na" : "You're here") : mins(t);
    $("#etaSub").textContent = done ? "Uncle Tenders" : `${km(left)} · ${TL() ? "Darating" : "Arrive"} ${clock(Date.now() + t * 1000)}`;
    $("#etaBar").style.width = `${Math.min(100, (d / R.total) * 100)}%`;
    const st = done ? R.steps[R.steps.length - 1] : next;
    $("#turnIco").innerHTML = icon(st);
    $("#turnDist").textContent = done ? "" : (TL() ? "Sa loob ng " : "In ") + km(Math.max(0, st.start - d));
    $("#turnTxt").textContent = say(st);
    markTurns(k, d);
    document.querySelectorAll("#routeSteps li").forEach((li, i) => { const on = i === Math.min(k + 1, R.steps.length - 1); li.classList.toggle("on", on); li.classList.toggle("past", i <= k && !on); });
    const on = $("#routeSteps li.on"), list = $("#routeSteps");
    if (on && list) { const top = on.offsetTop - list.offsetTop - 40; if (Math.abs(list.scrollTop - top) > 30) list.scrollTo({ top, behavior: "smooth" }); }
  }
  function renderSteps() {
    const ol = $("#routeSteps");
    ol.innerHTML = R.steps.map((s, i) => `<li data-i="${i}"><span class="si">${icon(s)}</span><span class="st"><b>${esc(say(s))}</b><small>${s.type === "arrive" ? "" : `${km(s.dist)} · ${mins(s.dur)}`}</small></span></li>`).join("");
    $("#routeSum").innerHTML = `<b>${mins(R.dur)}</b> · ${km(R.total)} · ${TL() ? "Darating" : "Arrive"} ${clock(Date.now() + R.dur * 1000)}`;
  }

  /* ---------- animated drive ---------- */
  function stopAnim() { if (anim) cancelAnimationFrame(anim.raf); anim = null; setPlay(false); }
  function setPlay(on) { const b = $("#mPlay"); if (b) { b.innerHTML = on ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'; b.setAttribute("aria-label", on ? "Pause" : "Play"); } }
  function zoomFor(total) { return total < 2500 ? 17 : total < 8000 ? 16 : total < 30000 ? 14.5 : total < 120000 ? 12.5 : 11; }
  function play(from = 0) {
    if (!R) return; stopLive(); stopAnim();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { hud(R.total); return; }
    const T = Math.max(9000, Math.min(24000, 6000 + R.total * 2.2)), z = zoomFor(R.total);
    let last = performance.now(), prog = from, bearing = map.getBearing();
    anim = { raf: 0, paused: false };
    setPlay(true);
    const frame = (now) => {
      if (!anim) return;
      const dt = now - last; last = now;
      const d0 = prog * R.total, nxt = R.steps[Math.min(stepIndex(d0) + 1, R.steps.length - 1)], toTurn = Math.max(0, nxt.start - d0);
      const near = Math.min(1, toTurn / Math.max(60, R.total * 0.04)); /* 0 right at a turn, 1 far from it */
      if (!anim.paused) prog = Math.min(1, prog + (dt / T) * (0.4 + 0.75 * near));
      const d = prog * R.total, { p, i } = pointAt(d), ahead = pointAt(Math.min(R.total, d + Math.max(40, R.total * 0.02))).p;
      bearing = lerpAng(bearing, brg(p, ahead), 0.08);
      map.getSource("done").setData({ type: "Feature", geometry: { type: "LineString", coordinates: [...R.coords.slice(0, i + 1), p] } });
      carMk.setLngLat(p).setRotation(bearing);
      map.jumpTo({ center: p, bearing, pitch: 64 - (1 - near) * 6, zoom: z + (1 - near) * 0.9 });
      hud(d);
      anim.prog = prog;
      if (prog >= 1) { setPlay(false); anim = null; arrived(); return; }
      anim.raf = requestAnimationFrame(frame);
    };
    anim.raf = requestAnimationFrame(frame);
  }
  function arrived() {
    map.easeTo({ center: DEST, zoom: 17.5, pitch: 60, bearing: map.getBearing() + 40, duration: 2200 });
    setTimeout(burst, 900);
    const el = document.querySelector(".utpin"); if (el) { el.classList.remove("bounce"); void el.offsetWidth; el.classList.add("bounce"); }
  }

  /* ---------- live guide (follows the phone's real location) ---------- */
  function stopLive() {
    if (live) { navigator.geolocation.clearWatch(live.id); live = null; }
    if (wake) { try { wake.release(); } catch (e) {} wake = null; }
    const b = $("#mLive"); if (b) { b.classList.remove("on"); b.textContent = TL() ? "Live na gabay" : "Live guide"; }
  }
  function nearest(p) {
    let best = 1e12, bi = 0; const from = live && live.i ? Math.max(0, live.i - 30) : 0;
    for (let i = from; i < R.coords.length; i++) { const d = hav(p, R.coords[i]); if (d < best) { best = d; bi = i; } }
    return { off: best, i: bi };
  }
  async function startLive() {
    if (!R) return showRoute();
    stopAnim(); orbit(false);
    if (!navigator.geolocation) return msg("This phone can't share its location here.");
    try { if ("wakeLock" in navigator) wake = await navigator.wakeLock.request("screen"); } catch (e) {}
    const b = $("#mLive"); b.classList.add("on"); b.textContent = TL() ? "Itigil" : "Stop guide";
    msg(TL() ? "Sinusundan ang location mo. Mag-ingat sa daan!" : "Following your location. Keep your eyes on the road!");
    live = { id: 0, i: 0, offCount: 0, busy: false };
    live.id = navigator.geolocation.watchPosition(async (pos) => {
      if (!live || live.busy) return;
      const p = [pos.coords.longitude, pos.coords.latitude];
      userMk.setLngLat(p);
      if (hav(p, DEST) < 30) { hud(R.total); stopLive(); msg(TL() ? "Nandito ka na. Salamat sa pagpunta!" : "You're here. Enjoy your chicken!"); arrived(); return; }
      const n = nearest(p);
      if (n.off > 70 && ++live.offCount >= 2) {
        live.busy = true; msg(TL() ? "Iniiba ang daan…" : "Finding a new route…");
        try { R = await fetchRoute(p, F().mode); drawRoute(); live.i = 0; live.offCount = 0; msg(""); } catch (e) {}
        if (live) live.busy = false; return;
      }
      if (n.off <= 70) live.offCount = 0;
      live.i = n.i;
      const d = R.cum[n.i], ahead = pointAt(Math.min(R.total, d + 50)).p;
      map.getSource("done").setData({ type: "Feature", geometry: { type: "LineString", coordinates: R.coords.slice(0, n.i + 1) } });
      carMk.setLngLat(p).setRotation(brg(p, ahead));
      map.easeTo({ center: p, bearing: brg(p, ahead), pitch: 62, zoom: 17, duration: 900 });
      hud(d);
    }, () => { msg(TL() ? "Nawala ang location. Subukan ulit." : "Lost your location. Try again."); stopLive(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }

  /* ---------- controls ---------- */
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || !R) return;
    if (b.id === "mPlay") { if (anim) { anim.paused = !anim.paused; setPlay(!anim.paused); } else play(0); }
    else if (b.id === "mReplay") play(0);
    else if (b.id === "m3d") { const flat = map.getPitch() > 10; b.textContent = flat ? "3D" : "2D"; if (!anim) map.easeTo({ pitch: flat ? 0 : 62, duration: 700 }); }
    else if (b.id === "mLive") { if (live) stopLive(); else startLive(); }
  });
  document.addEventListener("click", (e) => {
    const li = e.target.closest("#routeSteps li"); if (!li || !R || !map) return;
    stopAnim(); const s = R.steps[+li.dataset.i];
    map.flyTo({ center: s.loc, zoom: 17.5, pitch: 60, bearing: brg(s.loc, pointAt(Math.min(R.total, s.start + 40)).p), duration: 1400 });
    document.querySelectorAll("#routeSteps li").forEach((x) => x.classList.toggle("on", x === li));
  });
  /* travel mode changed after a route is showing: work it out again */
  document.addEventListener("findus-mode", () => { if (R && map) showRoute(); });
})();
