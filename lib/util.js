/** 通用工具：转义、金额、时区时间、月份、查询串 */
class ServiceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);

const money = (cents) => ((Number(cents) || 0) / 100).toFixed(2);

// 数据库存的是 UTC 时间，展示统一换算成北京时间
const TIME_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const shortTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16).replace("T", " ");
  const parts = {};
  for (const part of TIME_FORMATTER.formatToParts(date)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
};

const isValidPeriod = (period) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || ""));

function yuanToCents(input) {
  const text = String(input ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents > 0 ? cents : null;
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const csvLine = (cells) => cells.map(csvCell).join(",");

function currentMonth() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

function normalizeMonth(value, fallback) {
  if (!value) return fallback;
  const text = String(value);
  const parts = text.split('-');
  if (parts.length !== 2 || parts[0].length !== 4 || parts[1].length !== 2) return fallback;
  if (Number.isNaN(Number(parts[0])) || Number.isNaN(Number(parts[1]))) return fallback;
  return text;
}

function q(pairs) {
  const params = new URLSearchParams();
  for (const [key, value] of pairs) if (value !== "" && value != null) params.append(key, value);
  const text = params.toString();
  return text ? `?${text}` : "";
}

module.exports = {
  ServiceError,
  esc,
  money,
  shortTime,
  isValidPeriod,
  yuanToCents,
  csvCell,
  csvLine,
  currentMonth,
  normalizeMonth,
  q,
};
