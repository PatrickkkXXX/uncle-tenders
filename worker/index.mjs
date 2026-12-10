// Uncle Tenders on Cloudflare Workers.
// - Pages, scripts, images and menu.json are static assets: Cloudflare serves them without running this code.
// - /api/* runs this Worker, which hands the request to one Durable Object ("main").
//   All orders, settings, stock and photos live in that object's SQLite database, so every screen
//   sees the same data straight away and saves never overwrite each other.
import { DurableObject } from "cloudflare:workers";
import { bind, importItems, inventory } from "./store.mjs";
import { handle, onChange, useTicket } from "./api.mjs";

export class Shop extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    bind(ctx.storage.sql, env);
    /* screens send "ping" every 25 s to know the line is alive; Cloudflare answers "pong" without waking this object */
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    /* every order / table-request change: tell all open staff screens to reload */
    onChange(({ day, v }) => {
      const msg = JSON.stringify({ type: "changed", day, v });
      for (const ws of ctx.getWebSockets("staff")) { try { ws.send(msg); } catch (e) {} }
    });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/api/_migrate") return this.migrate(req);
    if (url.pathname === "/api/live") return this.live(req, url);
    return handle(req);
  }

  /* Live line for the owner, cashier and kitchen screens. The screen first gets a one-time ticket from
     /api/admin/rt (which checks the passcode), then opens wss://…/api/live?t=<ticket>.
     Hibernation: open lines cost nothing while nothing happens. */
  async live(req, url) {
    if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return new Response("expected websocket", { status: 426 });
    const role = await useTicket(url.searchParams.get("t"));
    if (!role) return new Response("unauthorized", { status: 401 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, ["staff", role]);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) { if (msg === "ping") ws.send("pong"); }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye"); } catch (e) {} }
  webSocketError() {}

  /* One-off copy from Netlify Blobs. Only works while the MIGRATION_TOKEN secret is set;
     delete it afterwards (wrangler secret delete MIGRATION_TOKEN) and this route answers 404. */
  async migrate(req) {
    const want = this.env.MIGRATION_TOKEN || "";
    const got = req.headers.get("x-migration-token") || "";
    const enc = new TextEncoder();
    const same = want.length >= 32 && got.length === want.length && crypto.subtle.timingSafeEqual(enc.encode(got), enc.encode(want));
    if (!same) return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
    const out = (d) => new Response(JSON.stringify(d), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    if (req.method === "POST") {
      const b = await req.json();
      return out({ imported: importItems(b.items || []) });
    }
    if (req.method === "GET") return out({ items: await inventory() });
    return new Response("method", { status: 405 });
  }
}

const SECURITY = { "x-content-type-options": "nosniff", "x-frame-options": "SAMEORIGIN", "x-robots-tag": "noindex, nofollow" };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      /* one shared object for the whole shop, placed in Asia-Pacific near the Philippines */
      const stub = env.SHOP.get(env.SHOP.idFromName("main"), { locationHint: "apac" });
      const res = await stub.fetch(req);
      if (res.webSocket) return res; /* live line: pass the WebSocket straight through */
      const out = new Response(res.body, res);
      for (const [k, v] of Object.entries(SECURITY)) if (!out.headers.has(k)) out.headers.set(k, v);
      return out;
    }
    return env.ASSETS.fetch(req);
  },
};
