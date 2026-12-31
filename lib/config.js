/** 环境变量与全局常量 */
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

module.exports = {
  PORT,
  HOST,
  SUPABASE_URL,
  SUPABASE_KEY,
  AUTH_SECRET,
  COOKIE_NAME,
  SESSION_MAX_AGE,
  MAX_USERS,
  CATEGORIES,
  STATUS_LABELS,
};
