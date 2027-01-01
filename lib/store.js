/** 数据缓存与成员/账单的公共读取 */
const { rest } = require("./db");
const { q } = require("./util");
const USERS_CACHE = { at: 0, rows: null };
// 账单按家庭分别缓存，避免把所有家庭的数据混在一起
const BILLS_CACHE = new Map();
const VIEWS_CACHE = { at: 0, rows: null };
const TTL = 30000;
// 页面缓存版本号：进程启动标识 + 数据变更次数，不依赖是否已经加载过账单
const BOOT_ID = Date.now().toString(36);
let BILLS_VERSION = 1;

async function listUsers() {
  const now = Date.now();
  if (USERS_CACHE.rows && now - USERS_CACHE.at < TTL) return USERS_CACHE.rows;
  const rows = await rest(
    "users",
    q([["select", "id,username,display_name,family_id"], ["order", "id.asc"]])
  );
  USERS_CACHE.rows = rows;
  USERS_CACHE.at = now;
  return rows;
}

// 只取同一个家庭的成员
async function familyMembers(familyId) {
  if (!familyId) return [];
  return (await listUsers()).filter((user) => user.family_id === familyId);
}

// 账单总量很小，按家庭一次取全量后在内存里筛选，避免多次请求
async function familyBills(familyId) {
  if (!familyId) return [];
  const hit = BILLS_CACHE.get(familyId);
  const now = Date.now();
  if (hit && now - hit.at < TTL) return hit.rows;
  const rows = await rest(
    "bills",
    q([
      ["select", "*"],
      ["family_id", `eq.${familyId}`],
      ["order", "period.desc"],
      ["order", "bill_no.desc"],
    ])
  );
  BILLS_CACHE.set(familyId, { at: now, rows });
  return rows;
}

// 浏览记录表很小，一次取全量用于计算「几人已看」
async function allViews() {
  const now = Date.now();
  if (VIEWS_CACHE.rows && now - VIEWS_CACHE.at < TTL) return VIEWS_CACHE.rows;
  const rows = await rest("bill_views", q([["select", "bill_id,user_id"]]));
  VIEWS_CACHE.rows = rows;
  VIEWS_CACHE.at = now;
  return rows;
}

// 任何写入后立即失效，保证看到的是最新数据
function invalidateBills() {
  BILLS_CACHE.clear();
  VIEWS_CACHE.at = 0;
  BILLS_VERSION += 1;
}

function invalidateUsers() {
  USERS_CACHE.at = 0;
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

module.exports = {
  listUsers,
  familyMembers,
  familyBills,
  allViews,
  invalidateUsers,
  invalidateBills,
  dataVersion,
  nameMap,
  withNames,
  statsOf,
};
