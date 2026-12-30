// 服务端环境变量与常量。默认值与线上部署保持一致，未配置环境变量也能直接运行。

export const SUPABASE_URL = (
  process.env.SUPABASE_URL || "https://pdgdajwktdxmcjdqfbsc.supabase.co"
).replace(/\/$/, "");

export const SUPABASE_KEY =
  process.env.SUPABASE_KEY || "sb_publishable_IqqujWt_dsiT1JqhluuNKA_PSbkDLAC";

export const AUTH_SECRET = process.env.AUTH_SECRET || "kids-ledger-dev-secret-change-me";

export const COOKIE_NAME = "ledger_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
