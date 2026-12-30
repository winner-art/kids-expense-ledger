/**
 * 孩子开销账本 · Node.js 零依赖版
 *
 * 只用 Node 内置模块（http / crypto / fs），数据通过 Supabase REST 接口读写，
 * 因此部署时不需要安装任何 npm 依赖。
 *
 * 本地运行：node server.js
 */

const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 8000);
const HOST = "0.0.0.0";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://pdgdajwktdxmcjdqfbsc.supabase.co").replace(/\/$/, "");
const SUPABASE_KEY =
  process.env.SUPABASE_KEY || "sb_publishable_IqqujWt_dsiT1JqhluuNKA_PSbkDLAC";
const AUTH_SECRET = process.env.AUTH_SECRET || "kids-ledger-dev-secret-change-me";

const COOKIE_NAME = "ledger_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

// 系统只允许两位家庭成员
const MAX_USERS = 2;

const CATEGORIES = [
  "餐饮零食",
  "学费托育",
  "兴趣班",
  "衣物鞋帽",
  "玩具图书",
  "医疗健康",
  "交通出行",
  "日用洗护",
  "亲子活动",
  "其他",
];
const STATUS_LABELS = { PENDING: "待确认", CONFIRMED: "已确认" };

// ---------------------------------------------------------------- 工具函数

class ServiceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);

const money = (cents) => ((Number(cents) || 0) / 100).toFixed(2);

// 数据库存的是 UTC 时间，展示统一换算成北京时间
const TIME_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const shortTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace("T", " ");
  const parts = {};
  for (const part of TIME_FORMATTER.formatToParts(date)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
};

const isValidPeriod = (period) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || ""));

function yuanToCents(input) {
  const text = String(input ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents > 0 ? cents : null;
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const csvLine = (cells) => cells.map(csvCell).join(",");

function currentMonth() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

function normalizeMonth(value, fallback) {
  if (!value) return fallback;
  const text = String(value);
  const parts = text.split('-');
  if (parts.length !== 2 || parts[0].length !== 4 || parts[1].length !== 2) return fallback;
  if (Number.isNaN(Number(parts[0])) || Number.isNaN(Number(parts[1]))) return fallback;
  return text;
}

function q(pairs) {
  const params = new URLSearchParams();
  for (const [key, value] of pairs) if (value !== "" && value != null) params.append(key, value);
  const text = params.toString();
  return text ? `?${text}` : "";
}

// ---------------------------------------------------------------- Supabase REST

async function rest(table, query = "", options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}${query}`, {
    method: options.method || "GET",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${text.slice(0, 200)}`);
  if (!text) return [];
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- 鉴权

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

// ---------------------------------------------------------------- 业务逻辑

const USERS_CACHE = { at: 0, rows: null };
const BILLS_CACHE = { at: 0, rows: null };

async function listUsers() {
  const now = Date.now();
  if (USERS_CACHE.rows && now - USERS_CACHE.at < 30000) return USERS_CACHE.rows;
  const rows = await rest("users", q([["select", "id,username,display_name"], ["order", "id.asc"]]));
  USERS_CACHE.rows = rows;
  USERS_CACHE.at = now;
  return rows;
}

// 账单总量很小，一次取全量后在内存里筛选，避免每次翻页打好几个请求
async function allBills() {
  const now = Date.now();
  if (BILLS_CACHE.rows && now - BILLS_CACHE.at < 30000) return BILLS_CACHE.rows;
  const rows = await rest("bills", q([["select", "*"], ["order", "period.desc"], ["order", "bill_no.desc"]]));
  BILLS_CACHE.rows = rows;
  BILLS_CACHE.at = now;
  return rows;
}

// 任何写入后立即失效，保证看到的是最新数据
function invalidateBills() {
  BILLS_CACHE.at = 0;
}

// 页面缓存版本号：数据一变就变，避免浏览器复用旧页面
function dataVersion() {
  const rows = BILLS_CACHE.rows;
  if (!rows) return "cold";
  let latest = "";
  for (const row of rows) {
    const stamp = String(row.updated_at || row.created_at || "");
    if (stamp > latest) latest = stamp;
  }
  return `${rows.length}-${latest.replace(/\D/g, "").slice(0, 14) || "0"}`;
}

function nameMap(users) {
  return new Map(users.map((user) => [user.id, user.display_name]));
}

function withNames(bill, names) {
  return {
    ...bill,
    creator_name: names.get(bill.created_by_id) || "—",
    confirmer_name: names.get(bill.confirmed_by_id) || "",
  };
}

function statsOf(bills) {
  return {
    totalCount: bills.length,
    totalCents: bills.reduce((sum, bill) => sum + bill.amount_cents, 0),
    pendingCount: bills.filter((bill) => bill.status === "PENDING").length,
    confirmedCount: bills.filter((bill) => bill.status === "CONFIRMED").length,
  };
}

async function listBills(uid, { status = "", period = "", keyword = "" } = {}) {
  const [bills, users] = await Promise.all([allBills(), listUsers()]);
  const kw = keyword.replace(/[,%()*]/g, " ").trim().toLowerCase();
  const matched = bills.filter((bill) => {
    if (STATUS_LABELS[status] && bill.status !== status) return false;
    if (period && bill.period !== period) return false;
    if (kw) {
      const hay = `${bill.bill_no} ${bill.category} ${bill.remark || ""}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
  // 最近创建的排在最前
  const ordered = [...matched].sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || "")) || b.id - a.id
  );
  const names = nameMap(users);
  return {
    myBills: ordered.filter((bill) => bill.created_by_id === uid).map((bill) => withNames(bill, names)),
    otherBills: ordered.filter((bill) => bill.created_by_id !== uid).map((bill) => withNames(bill, names)),
    familyBills: ordered.map((bill) => withNames(bill, names)),
    otherUser: users.find((user) => user.id !== uid) || null,
    myStats: statsOf(bills.filter((bill) => bill.created_by_id === uid)),
    otherStats: statsOf(bills.filter((bill) => bill.created_by_id !== uid)),
    familyStats: statsOf(bills),
    periods: [...new Set(bills.map((bill) => bill.period))].sort().reverse(),
  };
}

async function getBill(id) {
  const [bills, users] = await Promise.all([allBills(), listUsers()]);
  const bill = bills.find((row) => row.id === id);
  if (!bill) throw new ServiceError("开销记录不存在", 404);
  return withNames(bill, nameMap(users));
}

function readBillForm(form) {
  const period = String(form.period || "").trim();
  const category = String(form.category || "").trim();
  const remark = String(form.remark || "").trim();
  if (!isValidPeriod(period)) throw new ServiceError("月份格式不正确，应为 YYYY-MM，例如 2026-12");
  if (!category) throw new ServiceError("请选择开销类别");
  if (remark.length > 500) throw new ServiceError("备注不能超过 500 字");
  const amountCents = yuanToCents(form.amount);
  if (amountCents === null) throw new ServiceError("金额必须为大于 0 的数字，最多保留两位小数");
  return { period, category, remark: remark || null, amountCents };
}

// 编号按月独立递增：当月没有记录时从 0001 开始
async function nextBillNo(period) {
  const rows = (await allBills()).filter((bill) => bill.period === period);
  let max = 0;
  for (const row of rows) {
    const match = /-(\d+)$/.exec(String(row.bill_no || ""));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `K${period.replace("-", "")}-${String(max + 1).padStart(4, "0")}`;
}

async function createBill(uid, form) {
  const { period, category, remark, amountCents } = readBillForm(form);
  const now = new Date().toISOString();
  const billNo = await nextBillNo(period);
  const rows = await rest("bills", "", {
    method: "POST",
    prefer: "return=representation",
    body: {
      bill_no: billNo,
      period,
      category,
      amount_cents: amountCents,
      remark,
      status: "PENDING",
      submitted_at: now,
      created_by_id: uid,
    },
  });
  invalidateBills();
  return rows[0];
}

async function updateBill(id, uid, form) {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) throw new ServiceError("只能编辑自己创建的开销记录", 403);
  if (bill.status !== "PENDING") throw new ServiceError("该记录已被确认，不能再编辑");
  const { period, category, remark, amountCents } = readBillForm(form);
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: {
      period,
      category,
      amount_cents: amountCents,
      remark,
      updated_at: new Date().toISOString(),
    },
  });
  invalidateBills();
}

async function deleteBill(id, uid) {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) throw new ServiceError("只能删除自己创建的开销记录", 403);
  if (bill.status !== "PENDING") throw new ServiceError("该记录已被确认，不能删除");
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "DELETE",
    prefer: "return=minimal",
  });
  invalidateBills();
}

// 对方点开详情即算浏览：只记录第一次浏览，重复打开不再写库
async function markViewed(bill, uid) {
  if (bill.created_by_id === uid || bill.viewed_at) return bill;
  const now = new Date().toISOString();
  try {
    await rest("bills", q([["id", `eq.${bill.id}`], ["viewed_at", "is.null"]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { viewed_by_id: uid, viewed_at: now },
    });
  } catch (error) {
    // 标记失败不影响正常查看
    console.error("标记已浏览失败：", error.message);
    return bill;
  }
  invalidateBills();
  return { ...bill, viewed_by_id: uid, viewed_at: now };
}

// 打开「对方的开销」列表时，把对方还没被看过的记录一次性标记为已浏览
async function markAllViewed(uid) {
  const pending = (await allBills()).filter((bill) => bill.created_by_id !== uid && !bill.viewed_at);
  if (!pending.length) return;
  try {
    await rest("bills", q([["created_by_id", `neq.${uid}`], ["viewed_at", "is.null"]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { viewed_by_id: uid, viewed_at: new Date().toISOString() },
    });
  } catch (error) {
    console.error("批量标记已浏览失败：", error.message);
    return;
  }
  invalidateBills();
}

async function confirmBill(id, uid) {
  const bill = await getBill(id);
  if (bill.created_by_id === uid) throw new ServiceError("不能确认自己的记录，需要由对方用户确认", 403);
  if (bill.status !== "PENDING") throw new ServiceError("该记录已确认，无需重复确认");
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.PENDING"]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { status: "CONFIRMED", confirmed_by_id: uid, confirmed_at: new Date().toISOString() },
  });
  invalidateBills();
}

function parseScope(url) {
  const value = url.searchParams.get("scope");
  if (value === "mine" || value === "other") return value;
  return "all";
}

async function getSummary(mode, value, scope, uid) {
  const [all, users] = await Promise.all([allBills(), listUsers()]);
  const scoped =
    scope === "mine"
      ? all.filter((bill) => bill.created_by_id === uid)
      : scope === "other"
        ? all.filter((bill) => bill.created_by_id !== uid)
        : all;
  const isRange = mode === 'range';
  const [rangeFrom, rangeTo] = isRange ? String(value).split('~') : [null, null];
  const inRange = (period) =>
    mode === 'year'
      ? period.slice(0, 4) === value
      : isRange
        ? period >= (rangeFrom || '') && period <= (rangeTo || '')
        : period === value;
  const bills = scoped
    .filter((bill) => inRange(bill.period))
    .sort((a, b) => a.period.localeCompare(b.period) || a.bill_no.localeCompare(b.bill_no));
  const names = nameMap(users);

  const breakdown = {
    PENDING: { count: 0, totalCents: 0 },
    CONFIRMED: { count: 0, totalCents: 0 },
  };
  const categories = new Map();
  for (const bill of bills) {
    if (breakdown[bill.status]) {
      breakdown[bill.status].count += 1;
      breakdown[bill.status].totalCents += bill.amount_cents;
    }
    if (!categories.has(bill.category)) {
      categories.set(bill.category, { category: bill.category, billCount: 0, totalCents: 0 });
    }
    const item = categories.get(bill.category);
    item.billCount += 1;
    item.totalCents += bill.amount_cents;
  }

  const totalCents = bills.reduce((sum, bill) => sum + bill.amount_cents, 0);
  const byCategory = [...categories.values()]
    .map((item) => ({
      ...item,
      share: totalCents ? (item.totalCents / totalCents) * 100 : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.category.localeCompare(b.category, "zh-CN"));

  const monthlyMap = new Map();
  for (const bill of bills) {
    if (!monthlyMap.has(bill.period)) monthlyMap.set(bill.period, { period: bill.period, billCount: 0, totalCents: 0 });
    const row = monthlyMap.get(bill.period);
    row.billCount += 1;
    row.totalCents += bill.amount_cents;
  }

  return {
    mode,
    value,
    label: isRange ? rangeFrom + ' 至 ' + rangeTo : value,
    rangeFrom,
    rangeTo,
    options:
      mode === "year"
        ? [...new Set(scoped.map((bill) => bill.period.slice(0, 4)))].sort().reverse()
        : [...new Set(scoped.map((bill) => bill.period))].sort().reverse(),
    monthly: [...monthlyMap.values()].sort((a, b) => b.period.localeCompare(a.period)),
    totalBills: bills.length,
    totalCents,
    breakdown,
    byCategory,
    bills: bills.map((bill) => withNames(bill, names)),
  };
}

// ---------------------------------------------------------------- CSV

function categoryCsv(summary) {
  const lines = [csvLine(["统计范围", "开销类别", "记录数", "金额(元)", "占总开销(%)"])];
  for (const row of summary.byCategory) {
    const share = summary.totalCents ? (row.totalCents / summary.totalCents) * 100 : 0;
    lines.push(csvLine([summary.label, row.category, row.billCount, money(row.totalCents), share.toFixed(1)]));
  }
  lines.push(csvLine([summary.label, "合计", summary.totalBills, money(summary.totalCents), "100.0"]));
  return lines.join("\r\n");
}

function monthlyDetailCsv(bills) {
  const lines = [
    csvLine(["月份", "记录编号", "开销类别", "金额(元)", "状态", "记录人", "确认人", "备注", "记录时间"]),
  ];
  for (const bill of bills) {
    lines.push(
      csvLine([
        bill.period,
        bill.bill_no,
        bill.category,
        money(bill.amount_cents),
        STATUS_LABELS[bill.status] || bill.status,
        bill.creator_name || "",
        bill.confirmer_name || "",
        bill.remark || "",
        shortTime(bill.submitted_at),
      ])
    );
  }
  const total = bills.reduce((sum, bill) => sum + bill.amount_cents, 0);
  lines.push(csvLine(["合计", `共 ${bills.length} 笔`, "", money(total), "", "", "", "", ""]));
  return lines.join("\r\n");
}

// ---------------------------------------------------------------- 页面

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

let CSS = "";
let FAVICON = "";
const ICONS = new Map();

function loadIcons() {
  for (const name of ["apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
    for (const dir of [path.join(__dirname, "static"), path.join(__dirname, "..", "static")]) {
      try {
        ICONS.set(`/static/${name}`, fs.readFileSync(path.join(dir, name)));
        break;
      } catch {
        /* 继续尝试下一个位置 */
      }
    }
  }
}

function loadFavicon() {
  for (const candidate of [
    path.join(__dirname, "static", "favicon.svg"),
    path.join(__dirname, "..", "static", "favicon.svg"),
  ]) {
    try {
      FAVICON = fs.readFileSync(candidate, "utf8");
      return;
    } catch {
      /* 继续尝试下一个位置 */
    }
  }
}

function loadCss() {
  for (const candidate of [
    path.join(__dirname, "static", "style.css"),
    path.join(__dirname, "..", "static", "style.css"),
  ]) {
    try {
      CSS = fs.readFileSync(candidate, "utf8");
      return;
    } catch {
      /* 继续尝试下一个位置 */
    }
  }
  CSS = "body{font:14px/1.6 system-ui;margin:0}.wrap{max-width:1080px;margin:0 auto;padding:24px}";
}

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
    ${link("/summary", "summary", "汇总")}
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
  ${item("/bills/new", "new", "记一笔", `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`)}
  ${item("/summary", "summary", "汇总", `<svg viewBox="0 0 24 24"><path d="M5 19V10M12 19V5M19 19v-6"/></svg>`)}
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
<link rel="stylesheet" href="/static/style.css?v=26"></head><body>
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

// 先切换界面、再异步取数据：标签页瞬间切换，内容随后填入
function routerScript() {
  return `<script>
(function () {
  var wrap = document.querySelector("main.wrap");
  if (!wrap || !window.fetch || !window.DOMParser) return;

  var CACHE_TTL = 30000;
  var cache = {};

  function pathOf(url) {
    try {
      return new URL(url, location.origin).pathname;
    } catch (e) {
      return "";
    }
  }

  function activeKey(path) {
    if (path.indexOf("/bills/new") === 0) return "new";
    if (path.indexOf("/bills") === 0) return "bills";
    if (path.indexOf("/summary") === 0) return "summary";
    return "";
  }

  function setActive(path) {
    var key = activeKey(path);
    var links = document.querySelectorAll(".tabbar a, .topbar nav a");
    for (var i = 0; i < links.length; i++) {
      var mine = activeKey(pathOf(links[i].getAttribute("href") || ""));
      links[i].classList.toggle("active", key !== "" && mine === key);
    }
  }

  function grab(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    var main = doc.querySelector("main.wrap");
    return main ? main.innerHTML : null;
  }

  function load(url) {
    return fetch(url, { credentials: "same-origin" })
      .then(function (res) {
        if (!res.ok) throw new Error("http " + res.status);
        return res.text();
      })
      .then(grab);
  }

  function render(url, html) {
    wrap.innerHTML = html;
    setActive(pathOf(url));
    document.documentElement.classList.remove("navigating");
    window.scrollTo(0, 0);
  }

  // 先把标签高亮切过去，再用缓存或骨架屏占位，最后用真实数据替换
  function go(url) {
    var hit = cache[url];
    setActive(pathOf(url));
    if (hit && Date.now() - hit.at < CACHE_TTL) {
      render(url, hit.html);
    } else {
      document.documentElement.classList.add("navigating");
      wrap.innerHTML =
        '<div class="skeleton"><i style="width:64%"></i><i style="width:88%"></i><i style="width:52%"></i><i style="width:76%"></i></div>';
    }
    load(url)
      .then(function (html) {
        if (!html) {
          location.href = url;
          return;
        }
        cache[url] = { html: html, at: Date.now() };
        render(url, html);
        warm();
      })
      .catch(function () {
        location.href = url;
      });
  }

  // 空闲时把其他标签页也取回来，下次点击零等待
  function warm() {
    var links = document.querySelectorAll(".tabbar a");
    for (var i = 0; i < links.length; i++) {
      (function (href) {
        if (!href || cache[href]) return;
        if (pathOf(href) === location.pathname) return;
        load(href)
          .then(function (html) {
            if (html) cache[href] = { html: html, at: Date.now() };
          })
          .catch(function () {});
      })(links[i].getAttribute("href"));
    }
  }

  // 汇总页下钻：点了才去取对应层级的内容
  document.addEventListener("click", function (event) {
    var trigger = event.target.closest ? event.target.closest("[data-url]") : null;
    if (!trigger) return;
    event.preventDefault();
    var box = trigger.nextElementSibling;
    if (!box || !box.classList.contains("drill-box")) {
      box = document.createElement("div");
      box.className = "drill-box";
      trigger.parentNode.insertBefore(box, trigger.nextSibling);
    }
    if (box.dataset.loaded === "1") {
      box.hidden = !box.hidden;
      trigger.classList.toggle("open", !box.hidden);
      return;
    }
    trigger.classList.add("open");
    box.innerHTML = '<div class="skeleton"><i style="width:58%"></i><i style="width:82%"></i></div>';
    fetch(trigger.getAttribute("data-url"), { credentials: "same-origin" })
      .then(function (resp) {
        return resp.text();
      })
      .then(function (html) {
        box.innerHTML = html;
        box.dataset.loaded = "1";
      })
      .catch(function () {
        box.innerHTML = '<div class="empty">加载失败，请重试</div>';
      });
  });

  document.addEventListener("click", function (event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    var link = event.target.closest ? event.target.closest("a[href]") : null;
    if (!link || link.target === "_blank") return;
    var href = link.getAttribute("href") || "";
    if (href.charAt(0) !== "/" || href.indexOf("/export") >= 0) return;
    event.preventDefault();
    history.pushState({ url: href }, "", href);
    go(href);
  });

  // 确认框点了「取消」时事件已被取消，不能把页面停在加载状态
  document.addEventListener("submit", function (event) {
    if (event.defaultPrevented) return;
    document.documentElement.classList.add("navigating");
  });

  window.addEventListener("popstate", function () {
    go(location.pathname + location.search);
  });

  window.addEventListener("pageshow", function () {
    document.documentElement.classList.remove("navigating");
    warm();
  });

})();
</script>`;
}

function authPage(title, fields, button, footer, error) {
  return `<div class="auth"><h1>${esc(title)}</h1>
${error ? `<div class="flash error">${esc(error)}</div>` : ""}
<form method="post" class="stack">${fields}
<button class="btn primary" type="submit">${esc(button)}</button></form>
<p class="muted">${footer}</p></div>`;
}

const loginPage = (error) =>
  authPage(
    "孩子开销账本",
    `<label>用户名<input name="username" autocomplete="username" required autofocus></label>
     <label>密码<input name="password" type="password" autocomplete="current-password" required></label>`,
    "登录",
    `还没有账号？<a href="/register">立即注册</a>`,
    error
  );

const registerPage = (error) =>
  authPage(
    "注册家庭成员",
    `<label>用户名<input name="username" required minlength="3" maxlength="20"></label>
     <label>显示名称<input name="display_name" required maxlength="20" placeholder="例如：林妈妈"></label>
     <label>密码<input name="password" type="password" required minlength="6"></label>`,
    "注册并登录",
    `已有账号？<a href="/login">去登录</a>`,
    error
  );

const registerClosedPage = (count) => `<div class="auth">
  <h1>注册已关闭</h1>
  <div class="flash warn">本系统仅供 ${MAX_USERS} 位家庭成员使用，当前已有 ${count} 位成员。</div>
  <p class="muted">两位成员互为对方用户，可查看并确认对方记录。请使用已有账号登录。</p>
  <p style="margin-top:20px"><a class="btn primary" href="/login">去登录</a></p>
</div>`;

// 我的开销里额外显示对方是否点开看过这条记录
function statusCell(bill, tab) {
  const badge = `<span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span>`;
  if (tab !== "mine") return badge;
  const seen = bill.viewed_at
    ? `<span class="seen on">已浏览</span>`
    : `<span class="seen">未浏览</span>`;
  return `<span class="status-cell">${badge}${seen}</span>`;
}

function billsPage(data, filters) {
  const tab = filters.tab;
  const rows = tab === "others" ? data.otherBills : tab === "family" ? data.familyBills : data.myBills;
  const stats = tab === "others" ? data.otherStats : tab === "family" ? data.familyStats : data.myStats;
  const otherName = data.otherUser ? data.otherUser.display_name : "对方用户";
  const cards = [
    { label: "总数", value: stats.totalCount, sub: `${money(stats.totalCents)} 元`, filter: "" },
    {
      label: "待确认",
      value: stats.pendingCount,
      sub: tab === "mine" ? "等待对方确认" : tab === "others" ? "待你确认" : "双方未核对",
      filter: "PENDING",
    },
    { label: "已确认", value: stats.confirmedCount, sub: "双方已核对", filter: "CONFIRMED" },
  ];
  const tabQuery = (tab) =>
    `/bills?tab=${tab}` +
    (filters.status ? `&status=${encodeURIComponent(filters.status)}` : "") +
    (filters.period ? `&period=${encodeURIComponent(filters.period)}` : "") +
    (filters.keyword ? `&keyword=${encodeURIComponent(filters.keyword)}` : "");

  const opsOf = (bill) => {
    if (tab === "mine") {
      return bill.status === "PENDING"
        ? `<a class="btn small" href="/bills/${bill.id}/edit">编辑</a>
           <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条记录？');"><button class="btn small danger" type="submit">删除</button></form>`
        : "";
    }
    if (tab === "others" && bill.status === "PENDING") {
      return `<form method="post" action="/bills/${bill.id}/confirm" onsubmit="return confirm('确认这条记录无误？');"><button class="btn small primary" type="submit">确认</button></form>`;
    }
    return "";
  };

  const body = rows.length
    ? rows
        .map(
          (bill) => `<tr>
        <td data-label="编号"><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
        <td data-label="月份">${esc(bill.period)}</td>
        <td data-label="类别">${esc(bill.category)}</td>
        <td class="num" data-label="金额(元)">${money(bill.amount_cents)}</td>
        <td data-label="状态">${statusCell(bill, tab)}</td>
        <td data-label="确认人">${esc(bill.confirmer_name || "—")}</td>
        <td class="remark" data-label="备注" title="${esc(bill.remark || "")}">${esc(bill.remark || "—")}</td>
        <td class="ops">${opsOf(bill)}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="8" class="empty">这里还没有记录</td></tr>`;

  return `
<div class="page-head"><h1>开销记录</h1><a class="btn primary" href="/bills/new">+ 记一笔</a></div>
${
  tab === "mine" && data.otherStats.pendingCount
    ? `<div class="inline-action"><a class="btn" href="/bills?tab=others&status=PENDING">${esc(otherName)}有 ${data.otherStats.pendingCount} 条记录待你确认 →</a></div>`
    : ""
}
<div class="tabs">
  <a href="${tabQuery("mine")}" class="${tab === "mine" ? "active" : ""}">我的开销（${data.myStats.totalCount}）</a>
  <a href="${tabQuery("others")}" class="${tab === "others" ? "active" : ""}">${esc(otherName)}的开销（${data.otherStats.totalCount}）</a>
  <a href="${tabQuery("family")}" class="${tab === "family" ? "active" : ""}">全家开销（${data.familyStats.totalCount}）</a>
</div>
<div class="cards">${cards
    .map(
      (card) => `<a class="card-stat ${filters.status === card.filter ? "on" : ""}"
      href="/bills?tab=${filters.tab}&status=${card.filter}${filters.period ? `&period=${filters.period}` : ""}${filters.keyword ? `&keyword=${encodeURIComponent(filters.keyword)}` : ""}">
      <div class="label">${card.label}</div><div class="value">${card.value}</div><div class="sub">${card.sub}</div></a>`
    )
    .join("")}</div>
<form class="filters" method="get" action="/bills">
  <input type="hidden" name="tab" value="${esc(filters.tab)}">
  <select name="status"><option value="">全部状态</option>${Object.entries(STATUS_LABELS)
    .map(([key, label]) => `<option value="${key}" ${filters.status === key ? "selected" : ""}>${label}</option>`)
    .join("")}</select>
  <select name="period"><option value="">全部月份</option>${data.periods
    .map((period) => `<option value="${period}" ${filters.period === period ? "selected" : ""}>${period}</option>`)
    .join("")}</select>
  <input name="keyword" value="${esc(filters.keyword)}" placeholder="编号 / 类别 / 备注">
  <button class="btn" type="submit">筛选</button>
  ${filters.status || filters.period || filters.keyword ? `<a class="btn ghost" href="/bills?tab=${filters.tab}">清空</a>` : ""}
</form>
<div class="panel"><table class="cards-m bills-table">
  <thead><tr><th>编号</th><th>月份</th><th>类别</th><th class="num">金额(元)</th><th>状态</th><th>确认人</th><th>备注</th><th class="ops">操作</th></tr></thead>
  <tbody>${body}</tbody></table></div>`;
}

function billFormPage(title, action, bill, error) {
  return `
<div class="page-head"><h1>${esc(title)}</h1><a class="btn ghost" href="/bills">返回列表</a></div>
${error ? `<div class="flashes"><div class="flash error">${esc(error)}</div></div>` : ""}
<form method="post" action="${action}" class="panel form">
  <div class="grid-2">
    <label>月份<input type="month" name="period" value="${esc(bill.period || currentMonth())}" required></label>
    <label>开销类别<select name="category" required>${CATEGORIES.map(
      (item) => `<option value="${item}" ${bill.category === item ? "selected" : ""}>${item}</option>`
    ).join("")}</select></label>
  </div>
  <label>金额（元）<input name="amount" inputmode="decimal" placeholder="例如 68.50" value="${esc(bill.amount || "")}" required></label>
  <label>备注<textarea name="remark" rows="3" maxlength="500" placeholder="买了什么，可选">${esc(bill.remark || "")}</textarea></label>
  <div class="row-actions">
    <button class="btn primary" type="submit">保存</button>
  </div>
</form>`;
}

function passwordPage(error) {
  return `
<div class="page-head"><h1>修改密码</h1><a class="btn ghost" href="/bills">返回列表</a></div>
${error ? `<div class="flashes"><div class="flash error">${esc(error)}</div></div>` : ""}
<form method="post" action="/password" class="panel form">
  <label>当前密码<input type="password" name="current" required autocomplete="current-password"></label>
  <label>新密码<input type="password" name="next" required minlength="6" autocomplete="new-password" placeholder="至少 6 位"></label>
  <label>确认新密码<input type="password" name="confirm" required minlength="6" autocomplete="new-password"></label>
  <div class="row-actions">
    <button class="btn primary" type="submit">保存新密码</button>
  </div>
</form>`;
}

function billDetailPage(bill, user) {  const isOwner = bill.created_by_id === user.id;
  let actions = "";
  if (isOwner && bill.status === "PENDING") {
    actions = `<div class="row-actions">
  <a class="btn primary" href="/bills/${bill.id}/edit">编辑</a>
  <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条记录？');"><button class="btn danger" type="submit">删除</button></form>
</div>`;
  } else if (!isOwner && bill.status === "PENDING") {
    actions = `<div class="row-actions">
  <form method="post" action="/bills/${bill.id}/confirm" onsubmit="return confirm('确认这条记录无误？');"><button class="btn primary" type="submit">确认这条记录</button></form>
</div>`;
  } else if (!isOwner) {
    actions = `<p class="muted small">这条记录属于 ${esc(bill.creator_name)}，已由你确认，只能查看。</p>`;
  }

  return `
<div class="page-head"><h1>${esc(bill.bill_no)}</h1><a class="btn ghost" href="/bills">返回列表</a></div>
<div class="panel"><dl class="detail">
  <dt>月份</dt><dd>${esc(bill.period)}</dd>
  <dt>开销类别</dt><dd>${esc(bill.category)}</dd>
  <dt>金额</dt><dd class="money">${money(bill.amount_cents)} 元</dd>
  <dt>状态</dt><dd><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span></dd>
  <dt>记录人</dt><dd>${esc(bill.creator_name)}</dd>
  <dt>确认人</dt><dd>${esc(bill.confirmer_name || "—")}</dd>
  <dt>确认时间</dt><dd>${esc(shortTime(bill.confirmed_at))}</dd>
  <dt>浏览状态</dt><dd>${
    bill.viewed_at
      ? `${isOwner ? "对方已浏览" : "你已浏览"} · ${esc(shortTime(bill.viewed_at))}`
      : isOwner
        ? "对方还没看过这条记录"
        : "未浏览"
  }</dd>
  <dt>备注</dt><dd>${esc(bill.remark || "—")}</dd>
  <dt>记录时间</dt><dd>${esc(shortTime(bill.created_at))}</dd>
</dl></div>
${actions}`;
}

const MEMBER_COLORS = ["#0b9e5a", "#2f9bd6", "#c9a227", "#8b5cf6"];

// 按用户 id 固定配色，保证统计表与环形图颜色一致
function memberColorMap(rows) {
  const map = new Map();
  [...rows]
    .sort((a, b) => a.id - b.id)
    .forEach((row, index) => map.set(row.id, MEMBER_COLORS[index % MEMBER_COLORS.length]));
  return map;
}

// 按成员汇总（含待确认/已确认拆分）
function memberStats(summary) {
  const map = new Map();
  for (const bill of summary.bills) {
    if (!map.has(bill.created_by_id)) {
      map.set(bill.created_by_id, {
        id: bill.created_by_id,
        name: bill.creator_name,
        count: 0,
        totalCents: 0,
        pendingCount: 0,
        pendingCents: 0,
      });
    }
    const row = map.get(bill.created_by_id);
    row.count += 1;
    row.totalCents += bill.amount_cents;
    if (bill.status === "PENDING") {
      row.pendingCount += 1;
      row.pendingCents += bill.amount_cents;
    }
  }
  return [...map.values()].sort((a, b) => b.totalCents - a.totalCents);
}

// 成员开销统计：每位成员一行，点击条目展开该成员账目
function memberStatsHtml(summary, scope) {
  const rows = memberStats(summary);
  if (!rows.length) {
    return `<div class="panel"><h2>成员开销统计</h2><div class="empty">${esc(summary.label)} 没有记录</div></div>`;
  }
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const body = rows
    .map((row) => {
      const share = total ? (row.totalCents / total) * 100 : 0;
      return `<button class="drill-row" type="button" data-url="/summary/drill?level=bills&mode=${summary.mode}&value=${summary.value}&scope=${scope}&uid=${row.id}">
      <span class="drill-name">${esc(row.name)}<span class="member-sub">占比 ${share.toFixed(0)}% · 待确认 ${row.pendingCount} 笔 ${money(row.pendingCents)} 元</span></span>
      <span class="muted">${row.count} 笔</span>
      <span class="num">${money(row.totalCents)} 元</span>
      <span class="chev">›</span></button>`;
    })
    .join("");
  return `<div class="panel drill"><div class="panel-head"><h2>成员开销统计<span class="hint">点成员展开账目</span></h2></div><div>${body}</div></div>`;
}

// 成员开销占比环形图（替换原来的“类别占比”）
function memberShareHtml(summary) {
  const rows = memberStats(summary);
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const colorOf = memberColorMap(rows);
  if (!rows.length || total === 0) {
    return `<div class="panel"><h2>成员开销占比</h2><div class="empty">${esc(summary.label)} 没有记录</div></div>`;
  }
  let acc = 0;
  const stops = rows
    .map((row) => {
      const from = acc;
      acc += (row.totalCents / total) * 100;
      return `${colorOf.get(row.id)} ${from.toFixed(2)}% ${acc.toFixed(2)}%`;
    })
    .join(", ");
  const legend = rows
    .map((row) => {
      const share = (row.totalCents / total) * 100;
      return `<li class="split-item">
      <span class="split-dot" style="background:${colorOf.get(row.id)}"></span>
      <span class="split-name">${esc(row.name)}</span>
      <span class="split-meta">${row.count} 笔 · ${money(row.totalCents)} 元</span>
      <span class="split-pct">${share.toFixed(0)}%</span>
    </li>`;
    })
    .join("");
  return `<div class="panel">
  <h2>成员开销占比</h2>
  <div class="split">
    <div class="donut" style="background:conic-gradient(${stops})">
      <div class="donut-hole">
        <span class="donut-label">合计</span>
        <span class="donut-value">${money(total)}</span>
        <span class="donut-label">元</span>
      </div>
    </div>
    <ul class="split-list">${legend}</ul>
  </div>
</div>`;
}

function summaryPage(summary, scope) {
  const isYear = summary.mode === "year";
  const isMonth = summary.mode === "month";
  const isRange = summary.mode === "range";
  const options = summary.options.length ? summary.options : [summary.value];
  const optionHtml = options
    .map((item) => `<option value="${item}" ${summary.value === item ? "selected" : ""}>${item}</option>`)
    .join("");

  return `
<div class="page-head"><h1>开销汇总</h1>
  <div class="row-actions">
    <a class="btn" href="/summary/export?mode=${summary.mode}&value=${summary.value}&scope=${scope}&group=category">按类别汇总 CSV</a>
    <a class="btn" href="/summary/export?mode=${summary.mode}&value=${summary.value}&scope=${scope}&group=detail">明细 CSV</a>
  </div>
</div>
<div class="range-card">
  <div class="seg">
    <a href="/summary?mode=month&value=${isMonth ? summary.value : (isRange ? summary.rangeTo : currentMonth())}&scope=${scope}" class="seg-item${isMonth ? " active" : ""}">按月</a>
    <a href="/summary?mode=year&value=${isYear ? summary.value : (isRange ? summary.rangeTo.slice(0, 4) : summary.value.slice(0, 4))}&scope=${scope}" class="seg-item${isYear ? " active" : ""}">按年</a>
    <a href="/summary?mode=range&from=${isRange ? summary.rangeFrom : (isYear ? summary.value + "-01" : summary.value)}&to=${isRange ? summary.rangeTo : (isYear ? summary.value + "-12" : summary.value)}&scope=${scope}" class="seg-item${isRange ? " active" : ""}">按区间</a>
  </div>
  <form class="range-form" method="get" action="/summary">
    <input type="hidden" name="mode" value="${summary.mode}">
    ${isRange
      ? `<div class="range-inputs"><input type="month" name="from" value="${summary.rangeFrom}"><span class="range-sep">至</span><input type="month" name="to" value="${summary.rangeTo}"></div>`
      : `<select class="range-select" name="value">${optionHtml}</select>`}
    <button class="btn primary" type="submit">查看</button>
  </form>
</div>
<div class="cards">
  <div class="card-stat"><div class="label">记录笔数</div><div class="value">${summary.totalBills}</div><div class="sub">${esc(summary.label)}</div></div>
  <div class="card-stat"><div class="label">总金额</div><div class="value">${money(summary.totalCents)}</div><div class="sub">元</div></div>
  <div class="card-stat"><div class="label">待确认</div><div class="value">${summary.breakdown.PENDING.count}</div><div class="sub">${money(summary.breakdown.PENDING.totalCents)} 元</div></div>
  <div class="card-stat"><div class="label">已确认</div><div class="value">${summary.breakdown.CONFIRMED.count}</div><div class="sub">${money(summary.breakdown.CONFIRMED.totalCents)} 元</div></div>
</div>
${memberShareHtml(summary)}
${memberStatsHtml(summary, scope)}`;
}

// 按成员汇总行（点击后懒加载该成员的具体记录）
function memberRowsHtml(summary, scope) {
  const map = new Map();
  for (const bill of summary.bills) {
    if (!map.has(bill.created_by_id)) {
      map.set(bill.created_by_id, { id: bill.created_by_id, name: bill.creator_name, count: 0, totalCents: 0 });
    }
    const row = map.get(bill.created_by_id);
    row.count += 1;
    row.totalCents += bill.amount_cents;
  }
  const rows = [...map.values()].sort((a, b) => b.totalCents - a.totalCents);
  if (!rows.length) return `<div class="empty">${esc(summary.label)} 没有记录</div>`;
  return rows
    .map(
      (row) => `<button class="drill-row" type="button" data-url="/summary/drill?level=bills&mode=${summary.mode}&value=${summary.value}&scope=${scope}&uid=${row.id}">
      <span class="drill-name">${esc(row.name)}</span>
      <span class="muted">${row.count} 笔</span>
      <span class="num">${money(row.totalCents)} 元</span>
      <span class="chev">›</span></button>`
    )
    .join("");
}

function billRowsHtml(bills) {
  if (!bills.length) return `<div class="empty">没有记录</div>`;
  return `<table class="mini-table">
  <thead><tr><th>编号</th><th>月份</th><th>类别</th><th class="num">金额(元)</th><th>状态</th><th>备注</th></tr></thead>
  <tbody>${bills
    .map(
      (bill) => `<tr>
      <td><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
      <td>${esc(bill.period)}</td>
      <td>${esc(bill.category)}</td>
      <td class="num">${money(bill.amount_cents)}</td>
      <td><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status]}</span></td>
      <td title="${esc(bill.remark || "")}">${bill.remark ? esc(bill.remark) : "—"}</td>
    </tr>`
    )
    .join("")}</tbody></table>`;
}

// ---------------------------------------------------------------- HTTP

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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  const pathname = url.pathname;
  const method = req.method;
  const flash = flashOf(url);

  try {
    if (pathname === "/static/style.css") {
      // 带版本号访问，可以放心让浏览器缓存
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      return res.end(CSS);
    }

    if (pathname === "/favicon.svg") {
      if (!FAVICON) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      return res.end(FAVICON);
    }

    if (pathname === "/favicon.ico") {
      res.writeHead(302, { Location: "/favicon.svg" });
      return res.end();
    }

    if (pathname === "/manifest.webmanifest") {
      res.writeHead(200, {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      });
      return res.end(MANIFEST);
    }

    if (ICONS.has(pathname)) {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" });
      return res.end(ICONS.get(pathname));
    }

    const user = await currentUser(req);

    if (pathname === "/healthz") {
      return send(res, 200, "ok");
    }

    if (pathname === "/") {
      return redirect(res, user ? "/bills" : "/login");
    }

    if (pathname === "/login") {
      if (user) return redirect(res, "/bills");
      if (method === "POST") {
        const form = await readForm(req);
        const username = String(form.get("username") || "").trim();
        const password = String(form.get("password") || "");
        const rows = await rest("users", q([["select", "*"], ["username", `eq.${username}`]]));
        if (rows.length && verifyPassword(password, rows[0].password_hash)) {
          res.writeHead(302, { Location: "/bills", ...setSession(res, rows[0].id) });
          return res.end();
        }
        return send(res, 200, layout(null, "", loginPage("用户名或密码不正确"), flash));
      }
      return send(res, 200, layout(null, "", loginPage(null), flash));
    }

    if (pathname === "/register") {
      if (user) return redirect(res, "/bills");
      const users = await listUsers();
      const closed = users.length >= MAX_USERS;
      if (method === "POST") {
        if (closed) {
          return send(res, 200, layout(null, "", registerClosedPage(users.length), flash));
        }
        const form = await readForm(req);
        const username = String(form.get("username") || "").trim();
        const displayName = String(form.get("display_name") || "").trim();
        const password = String(form.get("password") || "");
        let error = null;
        if (username.length < 3 || username.length > 20) error = "用户名长度需为 3-20 个字符";
        else if (!displayName) error = "请填写显示名称";
        else if (password.length < 6) error = "密码至少 6 位";
        else {
          const existing = await rest("users", q([["select", "id"], ["username", `eq.${username}`]]));
          if (existing.length) error = "该用户名已被使用";
        }
        if (error) return send(res, 200, layout(null, "", registerPage(error), flash));
        // 插入前再确认一次名额，避免并发注册超过上限
        const latest = await listUsers();
        if (latest.length >= MAX_USERS) {
          return send(res, 200, layout(null, "", registerClosedPage(latest.length), flash));
        }
        const rows = await rest("users", "", {
          method: "POST",
          prefer: "return=representation",
          body: { username, display_name: displayName, password_hash: hashPassword(password) },
        });
        USERS_CACHE.at = 0;
        res.writeHead(302, { Location: "/bills?flash=" + encodeURIComponent("注册成功，已为你登录") + "&ft=ok", ...setSession(res, rows[0].id) });
        return res.end();
      }
      if (closed) return send(res, 200, layout(null, "", registerClosedPage(users.length), flash));
      return send(res, 200, layout(null, "", registerPage(null), flash));
    }

    if (!user) return redirect(res, "/login");

    // 页面允许浏览器短暂缓存，配合标签页预取实现秒开；有 flash 的跳转结果不缓存
    res.cacheable = method === "GET" && !url.searchParams.has("flash");
    if (res.cacheable) await allBills();

    if (pathname === "/logout" && method === "POST") {
      res.writeHead(302, {
        Location: "/login",
        "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      });
      return res.end();
    }

    if (pathname === "/password") {
      if (method === "GET") {
        return send(res, 200, layout(user, "", passwordPage(null), flash));
      }
      const form = await readForm(req);
      const current = String(form.get("current") || "");
      const next = String(form.get("next") || "");
      const confirm = String(form.get("confirm") || "");
      const rows = await rest("users", q([["select", "password_hash"], ["id", `eq.${user.id}`]]));
      let error = null;
      if (!rows.length || !verifyPassword(current, rows[0].password_hash)) error = "当前密码不正确";
      else if (next.length < 6) error = "新密码至少 6 位";
      else if (next !== confirm) error = "两次输入的新密码不一致";
      else if (next === current) error = "新密码不能与当前密码相同";
      if (error) return send(res, 200, layout(user, "", passwordPage(error), flash));
      await rest("users", q([["id", `eq.${user.id}`]]), {
        method: "PATCH",
        prefer: "return=minimal",
        body: { password_hash: hashPassword(next) },
      });
      return redirect(res, "/password", "密码已修改，下次登录请用新密码");
    }

    if (pathname === "/bills" && method === "GET") {
      const filters = {
        tab: ["others", "family"].includes(url.searchParams.get("tab")) ? url.searchParams.get("tab") : "mine",
        status: url.searchParams.get("status") || "",
        period: url.searchParams.get("period") || "",
        keyword: (url.searchParams.get("keyword") || "").trim(),
      };
      const data = await listBills(user.id, filters);
      // 走进「对方的开销」就算浏览过对方的记录
      if (filters.tab === "others") await markAllViewed(user.id);
      return send(res, 200, layout(user, "bills", billsPage(data, filters), flash));
    }

    if (pathname === "/bills/new") {
      if (method === "GET") {
        return send(res, 200, layout(user, "new", billFormPage("记一笔", "/bills/new", {}, null), flash));
      }
      const form = await readForm(req);
      const payload = Object.fromEntries(form.entries());
      try {
        const bill = await createBill(user.id, payload);
        return redirect(res, "/bills", `已保存 ${bill.bill_no}，等待对方确认`);
      } catch (error) {
        if (error instanceof ServiceError) {
          return send(res, 200, layout(user, "new", billFormPage("记一笔", "/bills/new", payload, error.message), flash));
        }
        throw error;
      }
    }

    const billMatch = pathname.match(/^\/bills\/(\d+)(\/edit|\/confirm|\/delete)?$/);
    if (billMatch) {
      const id = Number(billMatch[1]);
      const action = billMatch[2];

      if (action === "/edit") {
        if (method === "GET") {
          try {
            const bill = await getBill(id);
            if (bill.created_by_id !== user.id) return redirect(res, "/bills", "只能编辑自己创建的开销记录", "error");
            if (bill.status !== "PENDING") return redirect(res, `/bills/${id}`, "该记录已被确认，不能再编辑", "error");
            return send(
              res,
              200,
              layout(user, "bills", billFormPage("编辑记录", `/bills/${id}/edit`, {
                period: bill.period,
                category: bill.category,
                amount: money(bill.amount_cents),
                remark: bill.remark || "",
              }, null), flash)
            );
          } catch (error) {
            if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
            throw error;
          }
        }
        const form = await readForm(req);
        const payload = Object.fromEntries(form.entries());
        try {
          await updateBill(id, user.id, payload);
          return redirect(res, "/bills", "记录已更新");
        } catch (error) {
          if (error instanceof ServiceError) {
            return send(res, 200, layout(user, "bills", billFormPage("编辑记录", `/bills/${id}/edit`, payload, error.message), flash));
          }
          throw error;
        }
      }

      if (action === "/confirm" && method === "POST") {
        try {
          await confirmBill(id, user.id);
          return redirect(res, "/bills?tab=others", "已确认");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }

      if (action === "/delete" && method === "POST") {
        try {
          await deleteBill(id, user.id);
          return redirect(res, "/bills", "记录已删除");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }

      if (!action && method === "GET") {
        try {
          const bill = await markViewed(await getBill(id), user.id);
          return send(res, 200, layout(user, "bills", billDetailPage(bill, user), flash));
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }
    }

    // 汇总下钻：先按成员，再按成员的具体账目，均为点击时懒加载
    if (pathname === "/summary/drill" && method === "GET") {
      const scope = parseScope(url);
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'month' ? 'month' : modeParam === 'range' ? 'range' : 'year';
      const value =
        url.searchParams.get("value") || (mode === "year" ? currentMonth().slice(0, 4) : currentMonth());
      const summary = await getSummary(mode, value, scope, user.id);
      if (url.searchParams.get("level") === "bills") {
        const uid = Number(url.searchParams.get("uid"));
        return send(res, 200, billRowsHtml(summary.bills.filter((bill) => bill.created_by_id === uid)));
      }
      return send(res, 200, memberRowsHtml(summary, scope));
    }

    if (pathname === "/summary" && method === "GET") {
      const scope = "all";
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'month' ? 'month' : modeParam === 'range' ? 'range' : 'year';
      let value;
      if (mode === 'range') {
        let from = normalizeMonth(url.searchParams.get('from'), currentMonth().slice(0, 4) + '-01');
        let to = normalizeMonth(url.searchParams.get('to'), currentMonth());
        if (from > to) {
          const swap = from;
          from = to;
          to = swap;
        }
        value = from + '~' + to;
      } else {
        const fallback = mode === 'year' ? currentMonth().slice(0, 4) : currentMonth();
        value = url.searchParams.get('value') || url.searchParams.get('month') || fallback;
      }
      let summary = await getSummary(mode, value, scope, user.id);
      if (mode !== 'range' && !summary.options.includes(value) && summary.options.length) {
        summary = await getSummary(mode, summary.options[0], scope, user.id);
      }
      return send(res, 200, layout(user, "summary", summaryPage(summary, scope), flash));
    }

    if (pathname === "/summary/export" && method === "GET") {
      const scope = parseScope(url);
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'month' ? 'month' : modeParam === 'range' ? 'range' : 'year';
      const fallback = mode === 'range' ? currentMonth() + '~' + currentMonth() : mode === 'year' ? currentMonth().slice(0, 4) : currentMonth();
      const value = url.searchParams.get("value") || url.searchParams.get("month") || fallback;
      const summary = await getSummary(mode, value, scope, user.id);
      if (url.searchParams.get("group") === "detail") {
        return sendCsv(res, monthlyDetailCsv(summary.bills), `bills-${value}-${scope}.csv`);
      }
      return sendCsv(res, categoryCsv(summary), `summary-${value}-${scope}.csv`);
    }

    return send(res, 404, layout(user, "", `<div class="auth"><h1>404</h1><p class="muted">页面不存在</p><a class="btn primary" href="/bills">回到开销记录</a></div>`));
  } catch (error) {
    console.error("请求处理失败：", error);
    return send(
      res,
      500,
      layout(null, "", `<div class="auth"><h1>500</h1><p class="muted">服务器开小差了，请稍后重试</p><a class="btn primary" href="/bills">回到开销记录</a></div>`)
    );
  }
});

loadCss();
loadFavicon();
loadIcons();
server.listen(PORT, HOST, () => {
  console.log(`孩子开销账本已启动：http://${HOST}:${PORT}`);
});
