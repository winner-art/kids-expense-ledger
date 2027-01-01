/** 数据访问层：默认走 Supabase REST，LOCAL_DB=1 时走本地 JSON 文件 */
const { SUPABASE_URL, SUPABASE_KEY, LOCAL_DB } = require("./config");
const local = require("./db-local");

async function supabaseRest(table, query = "", options = {}) {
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

async function rest(table, query = "", options = {}) {
  if (LOCAL_DB) return local.rest(table, query, options);
  return supabaseRest(table, query, options);
}

module.exports = { rest };
