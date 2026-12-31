/** HTTP 响应与表单读取 */
const { COOKIE_NAME, SESSION_MAX_AGE } = require("./config");
const { createSession } = require("./auth");
function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": res.cacheable ? "private, max-age=20, stale-while-revalidate=20" : "no-store",
    ...headers,
  });
  res.end(body);
}

function redirect(res, location, flash, type = "ok") {
  const url = new URL(location, "http://local");
  if (flash) {
    url.searchParams.set("flash", flash);
    url.searchParams.set("ft", type);
  }
  res.writeHead(302, { Location: url.pathname + "?" + url.searchParams.toString() });
  res.end();
}

function sendCsv(res, text, filename) {
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
  });
  res.end("\ufeff" + text);
}

function setSession(res, uid) {
  const cookie = `${COOKIE_NAME}=${encodeURIComponent(createSession(uid))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}`;
  return { "Set-Cookie": cookie };
}

async function readForm(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

const flashOf = (url) => ({
  message: url.searchParams.get("flash"),
  type: url.searchParams.get("ft") || "ok",
});

module.exports = { send, redirect, sendCsv, setSession, readForm, flashOf };
