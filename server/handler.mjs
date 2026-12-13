import { getUser } from "./vercel-adapter.mjs";
import { getStore } from "./vercel-adapter.mjs";
import { scoped } from "./bindings.mjs";
import { transact } from "./database.mjs";
import { createHash } from "node:crypto";
import * as cam from "../nguon-goc/app/api/cam/route.ts";
import * as stand from "../nguon-goc/app/api/stand/route.ts";
import * as avatar from "../nguon-goc/app/api/avatar/route.ts";
import * as matches from "../nguon-goc/app/api/football/route.ts";
import * as refresh from "../nguon-goc/app/api/football/refresh/route.ts";
import { refreshFootball } from "../nguon-goc/lib/football-server.ts";
import { settleAuctions } from "../nguon-goc/lib/card-shop-server.ts";

const routes = new Map([
  ["/api/cam", cam],
  ["/api/stand", stand],
  ["/api/avatar", avatar],
  ["/api/football", matches],
  ["/api/football/refresh", refresh],
]);
const reply = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export async function dispatch(request, ctx) {
  const url = new URL(request.url),
    path = url.pathname.replace(/\/+$/, ""),
    method = request.method;
  const route = routes.get(path);
  if (!route && path !== "/api/session")
    return reply({ message: "Không tìm thấy." }, 404);
  if (
    route
      ? !["GET", "POST"].includes(method) || typeof route[method] !== "function"
      : method !== "GET"
  )
    return reply({}, 405);
  const post = method === "POST",
    h = request.headers;
  if (
    post &&
    (h.get("origin") !== url.origin || h.get("sec-fetch-site") === "cross-site")
  )
    return reply({}, 403);
  if (
    post &&
    !/^application\/json(?:\s*;|$)/i.test(h.get("content-type") || "")
  )
    return reply({}, 415);
  const cap = path === "/api/stand" ? 6000 : 210000;
  if (post && Number(h.get("content-length")) > cap) return reply({}, 413);
  const body = post ? await request.text() : undefined;
  if (post && Buffer.byteLength(body) > cap) return reply({}, 413);
  const player = ctx.user?.id
    ? createHash("sha256")
        .update("netlify:" + ctx.user.id)
        .digest("hex")
    : null;
  if (post && !player) return reply({ message: "Đăng nhập để tiếp tục." }, 401);
  if (path === "/api/session") return reply({ signed: !!player });
  return transact(ctx, async (_, db) => {
    // Rebuild every internal request. Never forward an inbound identity header.
    const headers = new Headers();
    if (player) headers.set("oai-authenticated-user-id", player);
    if (post) {
      headers.set("content-type", "application/json");
      headers.set("origin", url.origin);
    }
    const replyFromRoute = await scoped(db, ctx.founder || "", () =>
      route[method](new Request(url, { method, headers, body })),
    );
    replyFromRoute.headers.set("Cache-Control", "private, no-store");
    replyFromRoute.headers.set("Vary", "Cookie");
    return replyFromRoute;
  });
}
function config(context) {
  const scope = context?.deploy?.context || process.env.CONTEXT;
  const preview = scope && scope !== "production";
  return {
    store: getStore({
      name: preview ? "cam-preview" : "cam-world",
      consistency: "strong",
    }),
    founder: preview ? "" : process.env.CAM_FOUNDER_ID?.trim() || "",
  };
}
export async function handle(req, context) {
  try {
    const ctx = config(context);
    ctx.user = await getUser();
    return await dispatch(req, ctx);
  } catch (error) {
    // Never log headers, player records, codes or environment values.
    console.error("Cam: request not committed.", error?.name ?? "Error");
    return reply(
      {
        message:
          "Chưa kết nối được dữ liệu Cảm. Kiểm tra cấu hình máy chủ rồi thử lại.",
      },
      503,
    );
  }
}
export async function daily(req, context) {
  const ctx = config(context);
  await transact(ctx, async (_, db) => {
    const now = Date.now();
    await refreshFootball(db, now);
    await settleAuctions(db, Date.now());
  });
  return new Response(null, { status: 204 });
}
