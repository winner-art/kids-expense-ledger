/** 页面骨架：顶部导航、底部标签栏、整体布局 */
const { esc } = require("../lib/util");
const { dataVersion } = require("../lib/store");
const { routerScript } = require("./client");
function flashHtml(flash) {
  if (!flash || !flash.message) return "";
  return `<div class="flashes"><div class="flash ${esc(flash.type || "ok")}">${esc(flash.message)}</div></div>`;
}

function nav(user, active, q = "") {
  const link = (href, key, label) =>
    `<a href="${href}${q}" class="${active === key ? "active" : ""}">${label}</a>`;
  return `<header class="topbar">
  <span class="brand">孩子开销账本</span>
  <nav>
    ${link("/bills", "bills", "开销记录")}
    ${link("/bills/new", "new", "记一笔")}
    ${link("/summary", "summary", "历史汇总")}
    ${link("/family", "family", "家庭")}
  </nav>
  <div class="who"><span>${esc(user.display_name)}</span>
    <a class="link" href="/password">改密码</a>
    <form method="post" action="/logout"><button class="link" type="submit">退出</button></form>
  </div>
</header>`;
}

// 手机 App 模式下的底部标签栏
function tabbar(active, q = "") {
  const item = (href, key, label, icon) =>
    `<a href="${href}${q}" class="${active === key ? "active" : ""}">${icon}<span>${label}</span></a>`;
  return `<nav class="tabbar">
  ${item("/bills", "bills", "开销记录", `<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`)}
  ${item("/summary", "summary", "历史汇总", `<svg viewBox="0 0 24 24"><path d="M5 19V10M12 19V5M19 19v-6"/></svg>`)}
  ${item("/bills/new", "new", "记一笔", `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`)}
  ${item("/family", "family", "家庭", `<svg viewBox="0 0 24 24"><path d="M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1"/><circle cx="9" cy="7" r="3.2"/><path d="M17.5 13.2a3.6 3.6 0 0 0 0-6.4"/><path d="M21 19v-1a3.6 3.6 0 0 0-2.4-3.3"/></svg>`)}
</nav>`;
}

function layout(user, active, content, flash) {
  const q = user ? `?v=${encodeURIComponent(dataVersion())}` : "";
  return `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>孩子开销账本</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/static/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#0b9e5a">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="开销账本">
<link rel="stylesheet" href="/static/style.css?v=30"></head><body>
${user ? nav(user, active, q) : ""}
<main class="wrap">${flashHtml(flash)}${content}</main>
${user ? tabbar(active, q) : ""}
<script>
// iOS 上禁用捏合缩放，保持 App 手感
document.addEventListener("gesturestart", function (event) {
  event.preventDefault();
});
</script>
${user ? routerScript() : ""}
</body></html>`;
}

module.exports = { layout };
