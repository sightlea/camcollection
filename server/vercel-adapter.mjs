import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const DATA_DIR = process.env.CAM_DATA_DIR || "/tmp/cam-vercel-data";
const SECRET = process.env.CAM_SECRET || "cam-15-vercel-secret-key-2026";
const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || "";
mkdirSync(DATA_DIR, { recursive: true });

// 1. Bộ lưu trữ vĩnh viễn trên Vercel Blob qua HTTP API (không cần npm package)
export function getStore(name = "cam") {
  const dir = join(DATA_DIR, name);
  mkdirSync(dir, { recursive: true });
  return {
    async getWithMetadata(key) {
      if (BLOB_TOKEN) {
        try {
          const prefix = `cam-store/${name}/${encodeURIComponent(key)}`;
          const listRes = await fetch(`https://blob.vercel-storage.com?prefix=${encodeURIComponent(prefix)}&limit=1`, {
            headers: { authorization: `Bearer ${BLOB_TOKEN}` },
            cache: "no-store"
          });
          if (!listRes.ok) return null;
          const listData = await listRes.json();
          const item = listData?.blobs?.find((b) => b.pathname === prefix);
          if (!item?.url) return null;
          const fileRes = await fetch(item.url, { cache: "no-store" });
          if (!fileRes.ok) return null;
          const buf = await fileRes.arrayBuffer();
          return { data: buf, etag: item.uploadedAt || String(buf.byteLength) };
        } catch {
          return null;
        }
      }
      const f = join(dir, encodeURIComponent(key));
      if (!existsSync(f)) return null;
      const data = readFileSync(f);
      return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), etag: String(data.length) };
    },
    async set(key, arrayBuffer) {
      if (BLOB_TOKEN) {
        const blobPath = `cam-store/${name}/${encodeURIComponent(key)}`;
        const res = await fetch(`https://blob.vercel-storage.com/${blobPath}`, {
          method: "PUT",
          headers: {
            authorization: `Bearer ${BLOB_TOKEN}`,
            "x-api-version": "7",
            "x-add-random-suffix": "0",
            "content-type": "application/octet-stream"
          },
          body: Buffer.from(arrayBuffer)
        });
        if (!res.ok) throw new Error("Blob PUT failed: " + res.status);
        return { modified: true };
      }
      const f = join(dir, encodeURIComponent(key));
      const tmp = f + "." + randomBytes(4).toString("hex");
      writeFileSync(tmp, Buffer.from(arrayBuffer));
      renameSync(tmp, f);
      return { modified: true };
    }
  };
}

// 2. Xác thực tài khoản lưu vĩnh viễn trên Vercel Blob
const usersStore = getStore("auth-users");

async function readUsers() {
  const saved = await usersStore.getWithMetadata("users.json");
  if (!saved) return {};
  try { return JSON.parse(Buffer.from(saved.data).toString("utf8")); } catch { return {}; }
}
async function writeUsers(u) {
  await usersStore.set("users.json", Buffer.from(JSON.stringify(u, null, 2)));
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
export function verifyToken(token) {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", SECRET).update(body).digest("base64url");
  if (sig !== expected) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
}

function hashPass(pw, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
}
function checkPass(pw, stored) {
  const [salt, key] = (stored || "").split(":");
  if (!salt || !key) return false;
  const a = Buffer.from(key, "hex");
  const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function handleIdentity(req) {
  const url = new URL(req.url);
  const p = url.pathname;
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status, headers: { "content-type": "application/json" }
  });

  if (p.endsWith("/settings")) {
    return json({ external: {}, disable_signup: false, autoconfirm: true });
  }
  const body = req.method === "POST" || req.method === "PUT" ? await req.json().catch(() => ({})) : {};

  if (p.endsWith("/signup")) {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || password.length < 6) return json({ msg: "Email không hợp lệ hoặc mật khẩu dưới 6 ký tự." }, 400);
    const users = await readUsers();
    if (users[email]) return json({ msg: "Email này đã được đăng ký." }, 400);
    const id = "usr_" + randomBytes(8).toString("hex");
    const user_metadata = body.data || { full_name: email.split("@")[0] };
    users[email] = { id, email, pass: hashPass(password), user_metadata, created_at: new Date().toISOString() };
    await writeUsers(users);
    const access_token = signToken({ sub: id, email, user_metadata, exp: Date.now() + 30 * 86400000 });
    return json({ id, email, user_metadata, token: { access_token, expires_in: 2592000 } });
  }

  if (p.endsWith("/token")) {
    const email = String(body.username || body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const users = await readUsers();
    const u = users[email];
    if (!u || !checkPass(password, u.pass)) return json({ error: "invalid_grant", error_description: "Sai email hoặc mật khẩu." }, 400);
    const access_token = signToken({ sub: u.id, email: u.email, user_metadata: u.user_metadata, exp: Date.now() + 30 * 86400000 });
    return json({ access_token, token_type: "bearer", expires_in: 2592000, user: { id: u.id, email: u.email, user_metadata: u.user_metadata } });
  }

  if (p.endsWith("/user")) {
    const auth = req.headers.get("authorization") || "";
    const decoded = verifyToken(auth.replace(/^Bearer\s+/i, ""));
    if (!decoded) return json({ msg: "Chưa đăng nhập" }, 401);
    const users = await readUsers();
    const u = users[decoded.email];
    if (!u) return json({ msg: "Không tìm thấy tài khoản" }, 401);
    if (req.method === "PUT" && body.data) {
      u.user_metadata = { ...u.user_metadata, ...body.data };
      await writeUsers(users);
    }
    return json({ id: u.id, email: u.email, user_metadata: u.user_metadata });
  }

  if (p.endsWith("/logout")) return json({});
  if (p.endsWith("/recover")) return json({ msg: "Vui lòng liên hệ quản trị viên để đặt lại mật khẩu." });
  return json({});
}
