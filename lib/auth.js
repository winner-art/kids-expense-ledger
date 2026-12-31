/** 密码哈希与会话 Cookie */
const crypto = require("node:crypto");
const { AUTH_SECRET, COOKIE_NAME, SESSION_MAX_AGE } = require("./config");
const { listUsers } = require("./store");
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored || "").split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, "hex"), 32);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

const sign = (payload) =>
  crypto.createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");

function createSession(uid) {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Date.now() + SESSION_MAX_AGE * 1000 })
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readSession(cookieHeader) {
  const raw = String(cookieHeader || "");
  const match = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return null;
  const [payload, signature] = decodeURIComponent(match[1]).split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (
    signature.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  ) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.uid !== "number" || typeof data.exp !== "number") return null;
    return data.exp > Date.now() ? data.uid : null;
  } catch {
    return null;
  }
}

async function currentUser(req) {
  const uid = readSession(req.headers.cookie);
  if (!uid) return null;
  const rows = await listUsers();
  return rows.find((user) => user.id === uid) || null;
}

module.exports = { hashPassword, verifyPassword, createSession, readSession, currentUser };
