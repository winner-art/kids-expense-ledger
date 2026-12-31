/** Supabase REST 访问层 */
const { SUPABASE_URL, SUPABASE_KEY } = require("./config");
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

module.exports = { rest };
