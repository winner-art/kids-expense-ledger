/** 账单业务逻辑 */
const { STATUS_LABELS } = require("./config");
const { rest } = require("./db");
const { allBills, listUsers, invalidateBills, nameMap, withNames, statsOf } = require("./store");
const { ServiceError, isValidPeriod, yuanToCents, q } = require("./util");
async function listBills(uid, { status = "", period = "" } = {}) {
  const [bills, users] = await Promise.all([allBills(), listUsers()]);
  const matched = bills.filter((bill) => {
    if (STATUS_LABELS[status] && bill.status !== status) return false;
    if (period && bill.period !== period) return false;
    return true;
  });
  // 最近创建的排在最前
  const ordered = [...matched].sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || "")) || b.id - a.id
  );
  const names = nameMap(users);
  // 统计只算当前展示的月份，保证卡片数字和列表一致
  const scoped = period ? bills.filter((bill) => bill.period === period) : bills;
  return {
    myBills: ordered.filter((bill) => bill.created_by_id === uid).map((bill) => withNames(bill, names)),
    otherBills: ordered.filter((bill) => bill.created_by_id !== uid).map((bill) => withNames(bill, names)),
    otherUser: users.find((user) => user.id !== uid) || null,
    myStats: statsOf(scoped.filter((bill) => bill.created_by_id === uid)),
    otherStats: statsOf(scoped.filter((bill) => bill.created_by_id !== uid)),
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

module.exports = {
  listBills,
  getBill,
  readBillForm,
  nextBillNo,
  createBill,
  updateBill,
  deleteBill,
  markViewed,
  markAllViewed,
  confirmBill,
  parseScope,
  getSummary,
};
