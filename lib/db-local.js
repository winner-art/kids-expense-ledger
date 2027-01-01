/**
 * 本地预览用数据库：把 PostgREST 风格的请求落到一个 JSON 文件里
 *
 * 只在 LOCAL_DB=1 时启用，云端部署仍然走 Supabase。
 * 支持项目里实际用到的查询子集：select / order / eq / neq / is.null，
 * 以及 GET / POST / PATCH / DELETE 四种方法与 bill_views 的唯一约束。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DB_DIR = path.join(__dirname, "..", ".local-db");
const DB_FILE = path.join(DB_DIR, "data.json");
let cache = null;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

// 首次运行时写入的演示数据：一个家庭 + 两个成员 + 一个还没入组的新人
function seed() {
  const now = new Date().toISOString();
  const bill = (id, no, period, category, cents, status, creator, extra = {}) => ({
    id,
    bill_no: no,
    period,
    category,
    amount_cents: cents,
    remark: extra.remark || null,
    status,
    submitted_at: now,
    created_at: now,
    updated_at: null,
    created_by_id: creator,
    confirmed_by_id: extra.confirmer || null,
    confirmed_at: extra.confirmedAt || null,
    viewed_by_id: null,
    viewed_at: null,
    family_id: 1,
  });
  return {
    seq: { users: 3, bills: 6, families: 1, bill_views: 2 },
    families: [{ id: 1, name: "妞妞家", invite_code: "KIDS2026", created_at: now }],
    users: [
      { id: 1, username: "mama", display_name: "妞妞妈妈", password_hash: hashPassword("123456"), family_id: 1 },
      { id: 2, username: "baba", display_name: "妞妞爸爸", password_hash: hashPassword("123456"), family_id: 1 },
      { id: 3, username: "xiaoming", display_name: "小明", password_hash: hashPassword("123456"), family_id: null },
    ],
    bills: [
      bill(1, "K202701-0001", "2027-01", "餐饮零食", 6850, "PENDING", 1, { remark: "牛奶和酸奶" }),
      bill(2, "K202701-0002", "2027-01", "玩具图书", 12000, "PENDING", 2, { remark: "乐高积木" }),
      bill(3, "K202701-0003", "2027-01", "兴趣班", 38000, "CONFIRMED", 1, { confirmer: 2, confirmedAt: now }),
      bill(4, "K202701-0004", "2027-01", "衣物鞋帽", 15900, "CONFIRMED", 2, { confirmer: 1, confirmedAt: now }),
      bill(5, "K202612-0001", "2026-12", "餐饮零食", 5200, "CONFIRMED", 1, { confirmer: 2, confirmedAt: now }),
      bill(6, "K202612-0002", "2026-12", "亲子活动", 9800, "PENDING", 2, { remark: "动物园" }),
    ],
    bill_views: [
      { id: 1, bill_id: 2, user_id: 1, viewed_at: now },
      { id: 2, bill_id: 4, user_id: 1, viewed_at: now },
    ],
  };
}

function save(db) {
  cache = db;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const temp = `${DB_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}

function load() {
  if (cache) return cache;
  if (process.env.LOCAL_DB_RESET === "1") {
    cache = seed();
    save(cache);
    return cache;
  }
  try {
    cache = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return cache;
  } catch {
    cache = seed();
    save(cache);
    return cache;
  }
}

function nextId(db, table) {
  db.seq = db.seq || {};
  const maxExisting = db[table].reduce((max, row) => Math.max(max, Number(row.id) || 0), 0);
  const next = Math.max(Number(db.seq[table]) || 0, maxExisting) + 1;
  db.seq[table] = next;
  return next;
}

function parseQuery(query) {
  const params = new URLSearchParams(query || "");
  const filters = [];
  const orders = [];
  let select = "*";
  for (const [key, value] of params) {
    if (key === "select") select = value;
    else if (key === "order") orders.push(value);
    else filters.push([key, value]);
  }
  return { select, orders, filters };
}

function matches(row, filters) {
  return filters.every(([key, expression]) => {
    const [op, ...restParts] = String(expression).split(".");
    const target = restParts.join(".");
    const value = row[key];
    if (op === "eq") return String(value) === target;
    if (op === "neq") return String(value) !== target;
    if (op === "is") return target === "null" ? value === null || value === undefined : String(value) === target;
    return true;
  });
}

function orderRows(rows, orders) {
  if (!orders.length) return rows;
  const specs = orders.map((spec) => {
    const [field, direction] = String(spec).split(".");
    return { field, desc: direction === "desc" };
  });
  return [...rows].sort((a, b) => {
    for (const { field, desc } of specs) {
      const left = a[field];
      const right = b[field];
      if (left === right) continue;
      const cmp =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left ?? "").localeCompare(String(right ?? ""));
      return desc ? -cmp : cmp;
    }
    return 0;
  });
}

function project(rows, select) {
  if (!select || select === "*") return rows;
  const fields = select.split(",").map((field) => field.trim());
  return rows.map((row) => {
    const out = {};
    for (const field of fields) out[field] = row[field];
    return out;
  });
}

function rest(table, query = "", options = {}) {
  const db = load();
  if (!Array.isArray(db[table])) throw new Error(`本地数据库没有表：${table}`);
  const method = options.method || "GET";
  const { select, orders, filters } = parseQuery(query);

  if (method === "GET") {
    return project(orderRows(db[table].filter((row) => matches(row, filters)), orders), select);
  }

  if (method === "POST") {
    const list = Array.isArray(options.body) ? options.body : [options.body];
    const ignoreDuplicate = String(options.prefer || "").includes("ignore-duplicates");
    const inserted = [];
    for (const item of list) {
      const row = { id: nextId(db, table), ...item };
      if (table === "users" && db.users.some((user) => user.username === row.username)) {
        throw new Error("Supabase 409: duplicate key value violates unique constraint users_username_key");
      }
      if (table === "families" && db.families.some((family) => family.invite_code === row.invite_code)) {
        throw new Error("Supabase 409: duplicate key value violates unique constraint families_invite_code_key");
      }
      if (
        table === "bill_views" &&
        db.bill_views.some((view) => view.bill_id === row.bill_id && view.user_id === row.user_id)
      ) {
        if (!ignoreDuplicate) throw new Error("Supabase 409: duplicate key value violates unique constraint");
        continue;
      }
      if (table === "families" && !row.created_at) row.created_at = new Date().toISOString();
      if (table === "bill_views" && !row.viewed_at) row.viewed_at = new Date().toISOString();
      if (table === "bills" && !row.created_at) row.created_at = new Date().toISOString();
      db[table].push(row);
      inserted.push(row);
    }
    save(db);
    return inserted;
  }

  if (method === "PATCH") {
    const targets = db[table].filter((row) => matches(row, filters));
    for (const row of targets) Object.assign(row, options.body);
    save(db);
    return targets;
  }

  if (method === "DELETE") {
    db[table] = db[table].filter((row) => !matches(row, filters));
    save(db);
    return [];
  }

  throw new Error(`本地数据库不支持的方法：${method}`);
}

module.exports = { rest, DB_FILE };
