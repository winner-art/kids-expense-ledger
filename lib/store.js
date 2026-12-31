/** 数据缓存与成员/账单的公共读取 */
const { rest } = require("./db");
const { q } = require("./util");
const USERS_CACHE = { at: 0, rows: null };
const BILLS_CACHE = { at: 0, rows: null };
// 页面缓存版本号：进程启动标识 + 数据变更次数，不依赖是否已经加载过账单
const BOOT_ID = Date.now().toString(36);
let BILLS_VERSION = 1;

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
  BILLS_VERSION += 1;
}

// 页面缓存版本号：数据一变就变，避免浏览器复用旧页面
function dataVersion() {
  return `${BOOT_ID}.${BILLS_VERSION}`;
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

// 注册新成员后让成员列表立即失效
function invalidateUsers() {
  USERS_CACHE.at = 0;
}

module.exports = {
  listUsers,
  allBills,
  invalidateUsers,
  invalidateBills,
  dataVersion,
  nameMap,
  withNames,
  statsOf,
};
