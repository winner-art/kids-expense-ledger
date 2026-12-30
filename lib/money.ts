export function money(cents: number | null | undefined): string {
  return ((Number(cents) || 0) / 100).toFixed(2);
}

// 把「元」字符串转成整数分，非法输入返回 null
export function yuanToCents(input: unknown): number | null {
  const text = String(input ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents > 0 ? cents : null;
}
