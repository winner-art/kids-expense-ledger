/**
 * 静态资源：清单、样式、图标在启动时读入内存
 *
 * 样式按 static/css 目录下的文件名顺序拼接后一次性返回，
 * 浏览器仍然只请求 /static/style.css 一个地址。
 */
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const STATIC_DIR = path.join(ROOT, "static");
const CSS_DIR = path.join(STATIC_DIR, "css");

// 让 iPhone / Android 都能把网站装到桌面
const MANIFEST = JSON.stringify({
  name: "孩子开销账本",
  short_name: "开销账本",
  description: "家庭两人用的孩子开销记账本：一方记录，对方确认。",
  start_url: "/bills",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  lang: "zh-CN",
  background_color: "#f6f7f9",
  theme_color: "#0b9e5a",
  icons: [
    { src: "/static/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/static/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/static/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});

const assets = { manifest: MANIFEST, css: "", favicon: "", icons: new Map() };

function loadIcons() {
  for (const name of ["apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
    try {
      assets.icons.set(`/static/${name}`, fs.readFileSync(path.join(STATIC_DIR, name)));
    } catch {
      /* 缺文件时跳过 */
    }
  }
}

function loadFavicon() {
  try {
    assets.favicon = fs.readFileSync(path.join(STATIC_DIR, "favicon.svg"), "utf8");
  } catch {
    /* 缺文件时跳过 */
  }
}

function loadCss() {
  try {
    const names = fs
      .readdirSync(CSS_DIR)
      .filter((name) => name.endsWith(".css"))
      .sort();
    assets.css = names.map((name) => fs.readFileSync(path.join(CSS_DIR, name), "utf8")).join("\n");
  } catch {
    /* 样式目录缺失时走下面的兜底样式 */
  }
  if (!assets.css) {
    assets.css =
      "body{font:14px/1.6 system-ui;margin:0}.wrap{max-width:1080px;margin:0 auto;padding:24px}";
  }
}

module.exports = { assets, loadCss, loadFavicon, loadIcons };
