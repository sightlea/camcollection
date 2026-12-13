import { handle } from "../.cam-build/handler.mjs";
import { handleIdentity, verifyToken } from "../server/vercel-adapter.mjs";

export const config = { runtime: "nodejs" };

export default async function handler(req) {
  const url = new URL(req.url);
  if (url.pathname.startsWith("/.netlify/identity")) {
    return handleIdentity(req);
  }
  const auth = req.headers.get("authorization") || "";
  const decoded = verifyToken(auth.replace(/^Bearer\s+/i, ""));
  const context = {
    user: decoded ? { id: decoded.sub, email: decoded.email, user_metadata: decoded.user_metadata } : null
  };
  return handle(req, context);
}
