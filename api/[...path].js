import { handle } from "../.cam-build/handler.mjs";
import { handleIdentity, verifyToken } from "../server/vercel-adapter.mjs";

async function onRequest(request) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/.netlify/identity")) {
    return handleIdentity(request);
  }
  const auth = request.headers.get("authorization") || "";
  const decoded = verifyToken(auth.replace(/^Bearer\s+/i, ""));
  const context = {
    user: decoded ? { id: decoded.sub, email: decoded.email, user_metadata: decoded.user_metadata } : null
  };
  return handle(request, context);
}

export const GET = onRequest;
export const POST = onRequest;
export const PUT = onRequest;
export const DELETE = onRequest;
export const OPTIONS = onRequest;
