/**
 * 孩子开销账本 · Node.js 零依赖版
 *
 * 只用 Node 内置模块（http / crypto / fs），数据通过 Supabase REST 接口读写，
 * 因此部署时不需要安装任何 npm 依赖。
 *
 * 本地运行：PORT=8000 node node-server/server.js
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
const STATUS_LABELS = { DRAFT: "草稿", SUBMITTED: "已提交", MERGED: "已合并" };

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

const shortTime = (value) =>
  value ? String(value).slice(0, 16).replace("T", " ") : "—";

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

const BILL_SELECT = "*,created_by:users(id,username,display_name),merge:bill_merges(merge_no)";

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
  const rows = await rest(
    "users",
    q([["select", "id,username,display_name"], ["id", `eq.${uid}`]])
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------- 业务逻辑

function statsOf(bills) {
  return {
    totalCount: bills.length,
    totalCents: bills.reduce((sum, bill) => sum + bill.amount_cents, 0),
    draftCount: bills.filter((bill) => bill.status === "DRAFT").length,
    submittedCount: bills.filter((bill) => bill.status === "SUBMITTED").length,
    mergedCount: bills.filter((bill) => bill.status === "MERGED").length,
  };
}

async function listBills(uid, { status = "", period = "", keyword = "" } = {}) {
  const filters = [];
  if (STATUS_LABELS[status]) filters.push(["status", `eq.${status}`]);
  if (period) filters.push(["period", `eq.${period}`]);
  const kw = keyword.replace(/[,%()*]/g, " ").trim();
  if (kw) {
    filters.push([
      "or",
      `(bill_no.ilike.*${kw}*,category.ilike.*${kw}*,remark.ilike.*${kw}*)`,
    ]);
  }
  const base = [["select", BILL_SELECT], ...filters, ["order", "period.desc"], ["order", "bill_no.desc"]];
  const [myBills, otherBills, allBills, periods] = await Promise.all([
    rest("bills", q([...base, ["created_by_id", `eq.${uid}`]])),
    rest("bills", q([...base, ["created_by_id", `neq.${uid}`]])),
    rest("bills", q([["select", "status,amount_cents,created_by_id"]])),
    rest("bills", q([["select", "period"]])),
  ]);
  return {
    myBills,
    otherBills,
    myStats: statsOf(allBills.filter((bill) => bill.created_by_id === uid)),
    otherStats: statsOf(allBills.filter((bill) => bill.created_by_id !== uid)),
    periods: [...new Set(periods.map((row) => row.period))].sort().reverse(),
  };
}

async function getBill(id) {
  const rows = await rest("bills", q([["select", BILL_SELECT], ["id", `eq.${id}`]]));
  if (!rows.length) throw new ServiceError("开销记录不存在", 404);
  return rows[0];
}

async function createBill(uid, form) {
  const period = String(form.period || "").trim();
  const category = String(form.category || "").trim();
  const remark = String(form.remark || "").trim();
  if (!isValidPeriod(period)) throw new ServiceError("月份格式不正确，应为 YYYY-MM，例如 2026-12");
  if (!category) throw new ServiceError("请选择开销类别");
  if (remark.length > 500) throw new ServiceError("备注不能超过 500 字");
  const amountCents = yuanToCents(form.amount);
  if (amountCents === null) throw new ServiceError("金额必须为大于 0 的数字，最多保留两位小数");

  const submitNow = String(form.submit_now) === "1";
  const rows = await rest("bills", "", {
    method: "POST",
    prefer: "return=representation",
    body: {
      bill_no: `TMP-${crypto.randomUUID()}`,
      period,
      category,
      amount_cents: amountCents,
      remark: remark || null,
      status: submitNow ? "SUBMITTED" : "DRAFT",
      submitted_at: submitNow ? new Date().toISOString() : null,
      created_by_id: uid,
    },
  });
  const bill = rows[0];
  const billNo = `K${period.replace("-", "")}-${String(bill.id).padStart(4, "0")}`;
  await rest("bills", q([["id", `eq.${bill.id}`]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { bill_no: billNo },
  });
  return { ...bill, bill_no: billNo };
}

async function submitBill(id, uid) {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) throw new ServiceError("只能提交自己创建的开销记录", 403);
  if (bill.status !== "DRAFT") {
    throw new ServiceError(
      bill.status === "SUBMITTED" ? "该记录已提交，无需重复提交" : "该记录已合并，无法再次提交"
    );
  }
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.DRAFT"]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { status: "SUBMITTED", submitted_at: new Date().toISOString() },
  });
}

async function submitAllDrafts(uid, period) {
  const pairs = [["created_by_id", `eq.${uid}`], ["status", "eq.DRAFT"]];
  if (period) pairs.push(["period", `eq.${period}`]);
  const rows = await rest("bills", q(pairs), {
    method: "PATCH",
    prefer: "return=representation",
    body: { status: "SUBMITTED", submitted_at: new Date().toISOString() },
  });
  return rows.length;
}

async function deleteBill(id, uid) {
  const bill = await getBill(id);
  if (bill.created_by_id !== uid) throw new ServiceError("只能删除自己创建的开销记录", 403);
  if (bill.status !== "DRAFT") throw new ServiceError("只有草稿可以删除");
  await rest("bills", q([["id", `eq.${id}`], ["status", "eq.DRAFT"]]), {
    method: "DELETE",
    prefer: "return=minimal",
  });
}

async function createMerges(uid, period) {
  if (period && !isValidPeriod(period)) throw new ServiceError("月份格式不正确，应为 YYYY-MM");
  const pairs = [
    ["select", "*"],
    ["created_by_id", `eq.${uid}`],
    ["status", "eq.SUBMITTED"],
    ["order", "period.asc"],
    ["order", "bill_no.asc"],
  ];
  if (period) pairs.push(["period", `eq.${period}`]);
  const submitted = await rest("bills", q(pairs));

  const groups = new Map();
  for (const bill of submitted) {
    if (!groups.has(bill.period)) groups.set(bill.period, []);
    groups.get(bill.period).push(bill);
  }

  const created = [];
  const skipped = [];
  for (const [groupPeriod, group] of groups) {
    const existing = await rest(
      "bill_merges",
      q([["select", "merge_no"], ["created_by_id", `eq.${uid}`], ["period", `eq.${groupPeriod}`]])
    );
    if (existing.length) {
      skipped.push({
        period: groupPeriod,
        billCount: group.length,
        reason: `该月已存在合并单 ${existing[0].merge_no}，跳过以避免重复合并`,
      });
      continue;
    }
    const totalCents = group.reduce((sum, bill) => sum + bill.amount_cents, 0);
    const rows = await rest("bill_merges", "", {
      method: "POST",
      prefer: "return=representation",
      body: {
        merge_no: `TMP-${crypto.randomUUID()}`,
        period: groupPeriod,
        total_cents: totalCents,
        bill_count: group.length,
        created_by_id: uid,
      },
    });
    const merge = rows[0];
    const mergeNo = `M${groupPeriod.replace("-", "")}-${String(merge.id).padStart(3, "0")}`;
    await rest("bill_merges", q([["id", `eq.${merge.id}`]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { merge_no: mergeNo },
    });
    await rest("bills", q([["id", `in.(${group.map((bill) => bill.id).join(",")})`], ["status", "eq.SUBMITTED"]]), {
      method: "PATCH",
      prefer: "return=minimal",
      body: { status: "MERGED", merge_id: merge.id },
    });
    created.push({ mergeNo, period: groupPeriod, billCount: group.length, totalCents });
  }

  if (!created.length && !skipped.length) {
    throw new ServiceError("当前没有可合并的「已提交」记录，请先提交草稿记录");
  }
  return { created, skipped };
}

async function listMerges(uid) {
  const rows = await rest(
    "bill_merges",
    q([["select", "*,created_by:users(id,username,display_name)"], ["order", "period.desc"]])
  );
  return {
    myMerges: rows.filter((merge) => merge.created_by_id === uid),
    otherMerges: rows.filter((merge) => merge.created_by_id !== uid),
  };
}

async function getMerge(id) {
  const rows = await rest(
    "bill_merges",
    q([["select", "*,created_by:users(id,username,display_name)"], ["id", `eq.${id}`]])
  );
  if (!rows.length) throw new ServiceError("合并单不存在", 404);
  const merge = rows[0];
  merge.bills = await rest("bills", q([["select", "*"], ["merge_id", `eq.${id}`], ["order", "bill_no.asc"]]));
  return merge;
}

async function getMonthlySummary(month, scope, uid) {
  const owner = scope === "mine" ? [["created_by_id", `eq.${uid}`]] : [];
  const [bills, merges, periods] = await Promise.all([
    rest("bills", q([["select", "*,created_by:users(display_name)"], ["period", `eq.${month}`], ...owner, ["order", "bill_no.asc"]])),
    rest("bill_merges", q([["select", "total_cents"], ["period", `eq.${month}`], ...owner])),
    rest("bills", q([["select", "period"], ...owner])),
  ]);

  const breakdown = {
    DRAFT: { count: 0, totalCents: 0 },
    SUBMITTED: { count: 0, totalCents: 0 },
    MERGED: { count: 0, totalCents: 0 },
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

  return {
    month,
    availableMonths: [...new Set(periods.map((row) => row.period))].sort().reverse(),
    totalBills: bills.length,
    totalCents,
    breakdown,
    mergeCount: merges.length,
    mergeTotalCents: merges.reduce((sum, merge) => sum + merge.total_cents, 0),
    byCategory,
    bills,
  };
}

// ---------------------------------------------------------------- CSV

function categoryCsv(summary) {
  const lines = [csvLine(["月份", "开销类别", "记录数", "金额(元)", "占总开销(%)"])];
  for (const row of summary.byCategory) {
    const share = summary.totalCents ? (row.totalCents / summary.totalCents) * 100 : 0;
    lines.push(csvLine([summary.month, row.category, row.billCount, money(row.totalCents), share.toFixed(1)]));
  }
  lines.push(csvLine([summary.month, "合计", summary.totalBills, money(summary.totalCents), "100.0"]));
  return lines.join("\r\n");
}

function monthlyDetailCsv(bills) {
  const lines = [csvLine(["月份", "记录编号", "开销类别", "金额(元)", "状态", "备注", "提交时间", "记录人"])];
  for (const bill of bills) {
    lines.push(
      csvLine([
        bill.period,
        bill.bill_no,
        bill.category,
        money(bill.amount_cents),
        STATUS_LABELS[bill.status] || bill.status,
        bill.remark || "",
        shortTime(bill.submitted_at),
        bill.created_by ? bill.created_by.display_name : "",
      ])
    );
  }
  const total = bills.reduce((sum, bill) => sum + bill.amount_cents, 0);
  lines.push(csvLine(["合计", `共 ${bills.length} 笔`, "", money(total), "", "", "", ""]));
  return lines.join("\r\n");
}

function mergeDetailCsv(merge) {
  const lines = [csvLine(["合并单号", "记录编号", "月份", "开销类别", "金额(元)", "备注", "提交时间"])];
  for (const bill of merge.bills) {
    lines.push(
      csvLine([
        merge.merge_no,
        bill.bill_no,
        bill.period,
        bill.category,
        money(bill.amount_cents),
        bill.remark || "",
        shortTime(bill.submitted_at),
      ])
    );
  }
  lines.push(
    csvLine([merge.merge_no, "合计", merge.period, `共 ${merge.bill_count} 笔`, money(merge.total_cents), "", ""])
  );
  return lines.join("\r\n");
}

// ---------------------------------------------------------------- 页面

let CSS = "";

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

function nav(user, active) {
  const link = (href, key, label) =>
    `<a href="${href}" class="${active === key ? "active" : ""}">${label}</a>`;
  return `<header class="topbar">
  <a class="brand" href="/bills">孩子开销账本</a>
  <nav>
    ${link("/bills", "bills", "开销记录")}
    ${link("/bills/new", "new", "记一笔")}
    ${link("/merges", "merges", "月度合并单")}
    ${link("/summary", "summary", "月度汇总")}
  </nav>
  <div class="who"><span>${esc(user.display_name)}</span>
    <form method="post" action="/logout"><button class="link" type="submit">退出</button></form>
  </div>
</header>`;
}

function layout(user, active, content, flash) {
  return `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>孩子开销账本</title><link rel="stylesheet" href="/static/style.css"></head><body>
${user ? nav(user, active) : ""}
<main class="wrap">${flashHtml(flash)}${content}</main></body></html>`;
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

function billsPage(user, data, filters, flash) {
  const mine = filters.tab !== "others";
  const stats = mine ? data.myStats : data.otherStats;
  const rows = mine ? data.myBills : data.otherBills;
  const cards = [
    { label: "总数", value: stats.totalCount, sub: `${money(stats.totalCents)} 元`, filter: "" },
    { label: "草稿", value: stats.draftCount, sub: "待提交", filter: "DRAFT" },
    { label: "已提交", value: stats.submittedCount, sub: "待合并", filter: "SUBMITTED" },
    { label: "已合并", value: stats.mergedCount, sub: "已生成合并单", filter: "MERGED" },
  ];
  const tabQuery = (tab) =>
    `/bills?tab=${tab}` +
    (filters.status ? `&status=${encodeURIComponent(filters.status)}` : "") +
    (filters.period ? `&period=${encodeURIComponent(filters.period)}` : "") +
    (filters.keyword ? `&keyword=${encodeURIComponent(filters.keyword)}` : "");

  const body = rows.length
    ? rows
        .map(
          (bill) => `<tr>
        <td><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
        <td>${esc(bill.period)}</td>
        <td>${esc(bill.category)}</td>
        <td class="num">${money(bill.amount_cents)}</td>
        <td><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span></td>
        <td>${esc(bill.created_by ? bill.created_by.display_name : "—")}</td>
        <td class="remark" title="${esc(bill.remark || "")}">${esc(bill.remark || "")}</td>
        <td class="ops">${
          mine && bill.status === "DRAFT"
            ? `<form method="post" action="/bills/${bill.id}/submit"><button class="btn small" type="submit">提交</button></form>
               <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条草稿？');"><button class="btn small danger" type="submit">删除</button></form>`
            : ""
        }</td></tr>`
        )
        .join("")
    : `<tr><td colspan="8" class="empty">这里还没有记录</td></tr>`;

  return `
<div class="page-head"><h1>开销记录</h1><a class="btn primary" href="/bills/new">+ 记一笔</a></div>
<div class="tabs">
  <a href="${tabQuery("mine")}" class="${mine ? "active" : ""}">我的开销（可操作 ${data.myStats.totalCount}）</a>
  <a href="${tabQuery("others")}" class="${mine ? "" : "active"}">他人开销 · 只读（${data.otherStats.totalCount}）</a>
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
${
  mine && data.myStats.draftCount
    ? `<form method="post" action="/bills/submit-all" class="inline-action"><button class="btn" type="submit">一键提交我的 ${data.myStats.draftCount} 条草稿</button></form>`
    : ""
}
<div class="panel"><table>
  <thead><tr><th>编号</th><th>月份</th><th>类别</th><th class="num">金额(元)</th><th>状态</th><th>记录人</th><th>备注</th><th></th></tr></thead>
  <tbody>${body}</tbody></table></div>`;
}

function billNewPage(form, error) {
  return `
<div class="page-head"><h1>记一笔</h1><a class="btn ghost" href="/bills">返回列表</a></div>
${error ? `<div class="flashes"><div class="flash error">${esc(error)}</div></div>` : ""}
<form method="post" action="/bills/new" class="panel form">
  <div class="grid-2">
    <label>月份<input type="month" name="period" value="${esc(form.period || currentMonth())}" required></label>
    <label>开销类别<select name="category" required>${CATEGORIES.map(
      (item) => `<option value="${item}" ${form.category === item ? "selected" : ""}>${item}</option>`
    ).join("")}</select></label>
  </div>
  <label>金额（元）<input name="amount" inputmode="decimal" placeholder="例如 68.50" value="${esc(form.amount || "")}" required></label>
  <label>备注<textarea name="remark" rows="3" maxlength="500" placeholder="买了什么，可选">${esc(form.remark || "")}</textarea></label>
  <div class="row-actions">
    <button class="btn" type="submit" name="submit_now" value="0">保存草稿</button>
    <button class="btn primary" type="submit" name="submit_now" value="1">保存并提交</button>
  </div>
</form>`;
}

function billDetailPage(bill, user) {
  const isOwner = bill.created_by_id === user.id;
  return `
<div class="page-head"><h1>${esc(bill.bill_no)}</h1><a class="btn ghost" href="/bills">返回列表</a></div>
<div class="panel"><dl class="detail">
  <dt>月份</dt><dd>${esc(bill.period)}</dd>
  <dt>开销类别</dt><dd>${esc(bill.category)}</dd>
  <dt>金额</dt><dd class="money">${money(bill.amount_cents)} 元</dd>
  <dt>状态</dt><dd><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span></dd>
  <dt>记录人</dt><dd>${esc(bill.created_by ? bill.created_by.display_name : "—")}</dd>
  <dt>备注</dt><dd>${esc(bill.remark || "—")}</dd>
  <dt>提交时间</dt><dd>${esc(shortTime(bill.submitted_at))}</dd>
</dl></div>
${
  isOwner && bill.status === "DRAFT"
    ? `<div class="row-actions">
  <form method="post" action="/bills/${bill.id}/submit"><button class="btn primary" type="submit">提交这条记录</button></form>
  <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条草稿？');"><button class="btn danger" type="submit">删除草稿</button></form>
</div>`
    : isOwner
    ? ""
    : `<p class="muted small">这条记录属于 ${esc(bill.created_by ? bill.created_by.display_name : "他人")}，只读。</p>`
}`;
}

function mergesPage(data) {
  const table = (rows, withOwner) =>
    rows.length
      ? rows
          .map(
            (merge) => `<tr>
      <td><a href="/merges/${merge.id}">${esc(merge.merge_no)}</a></td>
      <td>${esc(merge.period)}</td>
      ${withOwner ? `<td>${esc(merge.created_by ? merge.created_by.display_name : "—")}</td>` : ""}
      <td class="num">${merge.bill_count}</td>
      <td class="num">${money(merge.total_cents)}</td>
      <td>${esc(shortTime(merge.created_at))}</td>
      <td class="ops"><a class="btn small" href="/merges/${merge.id}/export">导出 CSV</a></td>
    </tr>`
          )
          .join("")
      : `<tr><td colspan="${withOwner ? 7 : 6}" class="empty">暂无数据</td></tr>`;

  return `
<div class="page-head"><h1>月度合并单</h1>
  <form method="post" action="/merges" class="row-actions">
    <input type="month" name="period" class="compact">
    <button class="btn primary" type="submit">一键生成我的月度合并单</button>
  </form>
</div>
<p class="muted small">每人每月一张；已合并过的月份会自动跳过，月份留空表示把所有待合并的月份一起处理。</p>
<h2>我的合并单（${data.myMerges.length}）</h2>
<div class="panel"><table>
  <thead><tr><th>合并单号</th><th>月份</th><th class="num">笔数</th><th class="num">合计(元)</th><th>生成时间</th><th></th></tr></thead>
  <tbody>${table(data.myMerges, false)}</tbody></table></div>
<h2>他人合并单 · 只读（${data.otherMerges.length}）</h2>
<div class="panel"><table>
  <thead><tr><th>合并单号</th><th>月份</th><th>生成人</th><th class="num">笔数</th><th class="num">合计(元)</th><th>生成时间</th><th></th></tr></thead>
  <tbody>${table(data.otherMerges, true)}</tbody></table></div>`;
}

function mergeDetailPage(merge) {
  return `
<div class="page-head"><h1>${esc(merge.merge_no)}</h1>
  <div class="row-actions">
    <a class="btn" href="/merges/${merge.id}/export">导出明细 CSV</a>
    <a class="btn ghost" href="/merges">返回列表</a>
  </div>
</div>
<div class="panel"><dl class="detail">
  <dt>月份</dt><dd>${esc(merge.period)}</dd>
  <dt>生成人</dt><dd>${esc(merge.created_by ? merge.created_by.display_name : "—")}</dd>
  <dt>明细笔数</dt><dd>${merge.bill_count}</dd>
  <dt>合计金额</dt><dd class="money">${money(merge.total_cents)} 元</dd>
  <dt>生成时间</dt><dd>${esc(shortTime(merge.created_at))}</dd>
</dl></div>
<div class="panel"><table>
  <thead><tr><th>记录编号</th><th>类别</th><th class="num">金额(元)</th><th>备注</th><th>提交时间</th></tr></thead>
  <tbody>${
    merge.bills.length
      ? merge.bills
          .map(
            (bill) => `<tr><td><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
      <td>${esc(bill.category)}</td><td class="num">${money(bill.amount_cents)}</td>
      <td class="remark">${esc(bill.remark || "")}</td><td>${esc(shortTime(bill.submitted_at))}</td></tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="empty">这张合并单下没有明细</td></tr>`
  }</tbody></table></div>`;
}

function summaryPage(summary, scope) {
  const monthOptions = summary.availableMonths.length
    ? summary.availableMonths.map(
        (month) => `<option value="${month}" ${summary.month === month ? "selected" : ""}>${month}</option>`
      )
    : `<option value="${summary.month}" selected>${summary.month}（无数据）</option>`;

  return `
<div class="page-head"><h1>月度汇总</h1>
  <div class="row-actions">
    <a class="btn" href="/summary/export?month=${summary.month}&scope=${scope}&group=category">按类别汇总 CSV</a>
    <a class="btn" href="/summary/export?month=${summary.month}&scope=${scope}&group=detail">当月明细 CSV</a>
  </div>
</div>
<div class="tabs">
  <a href="/summary?month=${summary.month}&scope=mine" class="${scope === "mine" ? "active" : ""}">我的开销汇总</a>
  <a href="/summary?month=${summary.month}&scope=all" class="${scope === "all" ? "active" : ""}">全部家庭成员 · 只读</a>
</div>
<form class="filters" method="get" action="/summary">
  <input type="hidden" name="scope" value="${scope}">
  <select name="month">${monthOptions}</select>
  <button class="btn" type="submit">查看</button>
</form>
<div class="cards">
  <div class="card-stat"><div class="label">记录笔数</div><div class="value">${summary.totalBills}</div><div class="sub">${esc(summary.month)}</div></div>
  <div class="card-stat"><div class="label">总金额</div><div class="value">${money(summary.totalCents)}</div><div class="sub">元</div></div>
  <div class="card-stat"><div class="label">合并单</div><div class="value">${summary.mergeCount}</div><div class="sub">${money(summary.mergeTotalCents)} 元</div></div>
  <div class="card-stat"><div class="label">开销类别</div><div class="value">${summary.byCategory.length}</div><div class="sub">种</div></div>
</div>
<div class="grid-2 gap">
  <div class="panel"><h2>状态分布</h2><table>
    <thead><tr><th>状态</th><th class="num">笔数</th><th class="num">金额(元)</th></tr></thead>
    <tbody>${Object.keys(STATUS_LABELS)
      .map(
        (key) => `<tr><td><span class="badge ${key.toLowerCase()}">${STATUS_LABELS[key]}</span></td>
        <td class="num">${summary.breakdown[key].count}</td>
        <td class="num">${money(summary.breakdown[key].totalCents)}</td></tr>`
      )
      .join("")}</tbody></table></div>
  <div class="panel"><h2>类别占比</h2><table>
    <thead><tr><th>类别</th><th class="num">笔数</th><th class="num">金额(元)</th><th class="num">占比</th></tr></thead>
    <tbody>${
      summary.byCategory.length
        ? summary.byCategory
            .map(
              (row) => `<tr><td>${esc(row.category)}<div class="bar"><span style="width:${row.share.toFixed(1)}%"></span></div></td>
        <td class="num">${row.billCount}</td><td class="num">${money(row.totalCents)}</td>
        <td class="num">${row.share.toFixed(1)}%</td></tr>`
            )
            .join("")
        : `<tr><td colspan="4" class="empty">${esc(summary.month)} 没有记录</td></tr>`
    }</tbody></table></div>
</div>`;
}

// ---------------------------------------------------------------- HTTP

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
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
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      return res.end(CSS);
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
      if (method === "POST") {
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
        const rows = await rest("users", "", {
          method: "POST",
          prefer: "return=representation",
          body: { username, display_name: displayName, password_hash: hashPassword(password) },
        });
        res.writeHead(302, { Location: "/bills?flash=" + encodeURIComponent("注册成功，已为你登录") + "&ft=ok", ...setSession(res, rows[0].id) });
        return res.end();
      }
      return send(res, 200, layout(null, "", registerPage(null), flash));
    }

    if (!user) return redirect(res, "/login");

    if (pathname === "/logout" && method === "POST") {
      res.writeHead(302, {
        Location: "/login",
        "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      });
      return res.end();
    }

    if (pathname === "/bills" && method === "GET") {
      const filters = {
        tab: url.searchParams.get("tab") === "others" ? "others" : "mine",
        status: url.searchParams.get("status") || "",
        period: url.searchParams.get("period") || "",
        keyword: (url.searchParams.get("keyword") || "").trim(),
      };
      const data = await listBills(user.id, filters);
      return send(res, 200, layout(user, "bills", billsPage(user, data, filters, flash), flash));
    }

    if (pathname === "/bills/new") {
      if (method === "GET") {
        return send(res, 200, layout(user, "new", billNewPage({}, null), flash));
      }
      const form = await readForm(req);
      const payload = Object.fromEntries(form.entries());
      try {
        const bill = await createBill(user.id, payload);
        return redirect(res, "/bills", `已保存 ${bill.bill_no}`);
      } catch (error) {
        if (error instanceof ServiceError) {
          return send(res, 200, layout(user, "new", billNewPage(payload, error.message), flash));
        }
        throw error;
      }
    }

    if (pathname === "/bills/submit-all" && method === "POST") {
      const form = await readForm(req);
      const count = await submitAllDrafts(user.id, form.get("period") || null);
      return redirect(res, "/bills", count ? `已提交 ${count} 条草稿` : "没有需要提交的草稿");
    }

    const billMatch = pathname.match(/^\/bills\/(\d+)(\/submit|\/delete)?$/);
    if (billMatch) {
      const id = Number(billMatch[1]);
      const action = billMatch[2];
      if (action === "/submit" && method === "POST") {
        try {
          await submitBill(id, user.id);
          return redirect(res, "/bills", "已提交");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }
      if (action === "/delete" && method === "POST") {
        try {
          await deleteBill(id, user.id);
          return redirect(res, "/bills", "草稿已删除");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }
      if (!action && method === "GET") {
        try {
          const bill = await getBill(id);
          return send(res, 200, layout(user, "bills", billDetailPage(bill, user), flash));
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }
    }

    if (pathname === "/merges" && method === "GET") {
      const data = await listMerges(user.id);
      return send(res, 200, layout(user, "merges", mergesPage(data), flash));
    }

    if (pathname === "/merges" && method === "POST") {
      const form = await readForm(req);
      try {
        const result = await createMerges(user.id, form.get("period") || null);
        if (result.created.length) {
          const item = result.created[0];
          return redirect(
            res,
            "/merges",
            `已生成 ${item.mergeNo}（${item.billCount} 笔，合计 ${money(item.totalCents)} 元）`
          );
        }
        return redirect(res, "/merges", result.skipped[0].reason, "warn");
      } catch (error) {
        if (error instanceof ServiceError) return redirect(res, "/merges", error.message, "error");
        throw error;
      }
    }

    const mergeMatch = pathname.match(/^\/merges\/(\d+)(\/export)?$/);
    if (mergeMatch && method === "GET") {
      const id = Number(mergeMatch[1]);
      try {
        const merge = await getMerge(id);
        if (mergeMatch[2]) {
          return sendCsv(res, mergeDetailCsv(merge), `${merge.merge_no}.csv`);
        }
        return send(res, 200, layout(user, "merges", mergeDetailPage(merge), flash));
      } catch (error) {
        if (error instanceof ServiceError) return redirect(res, "/merges", error.message, "error");
        throw error;
      }
    }

    if (pathname === "/summary" && method === "GET") {
      const scope = url.searchParams.get("scope") === "all" ? "all" : "mine";
      const month = url.searchParams.get("month") || currentMonth();
      let summary = await getMonthlySummary(month, scope, user.id);
      if (!summary.availableMonths.includes(month) && summary.availableMonths.length) {
        summary = await getMonthlySummary(summary.availableMonths[0], scope, user.id);
      }
      return send(res, 200, layout(user, "summary", summaryPage(summary, scope), flash));
    }

    if (pathname === "/summary/export" && method === "GET") {
      const scope = url.searchParams.get("scope") === "all" ? "all" : "mine";
      const month = url.searchParams.get("month") || currentMonth();
      const summary = await getMonthlySummary(month, scope, user.id);
      if (url.searchParams.get("group") === "detail") {
        return sendCsv(res, monthlyDetailCsv(summary.bills), `bills-${month}-${scope}.csv`);
      }
      return sendCsv(res, categoryCsv(summary), `summary-${month}-${scope}.csv`);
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
server.listen(PORT, HOST, () => {
  console.log(`孩子开销账本已启动：http://${HOST}:${PORT}`);
});
