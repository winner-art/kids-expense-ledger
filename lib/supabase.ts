import { SUPABASE_KEY, SUPABASE_URL } from "./env";

type RestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  prefer?: string;
  body?: unknown;
};

// 通过 Supabase 的 REST 接口读写，避免引入额外依赖
export async function rest<T = unknown>(
  table: string,
  query = "",
  options: RestOptions = {},
): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}${query}`, {
    method: options.method || "GET",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase ${response.status}: ${text.slice(0, 200)}`);
  }
  if (!text) return [] as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return [] as T;
  }
}

// 按需拼接查询参数，空值自动忽略
export function q(pairs: [string, string | number | null | undefined][]): string {
  const params = new URLSearchParams();
  for (const [key, value] of pairs) {
    if (value !== "" && value != null) params.append(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}
