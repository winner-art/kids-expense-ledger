// 纯常量，可安全被客户端组件引用（不含任何密钥）
export const MAX_USERS = 2;

export const CATEGORIES = [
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
] as const;

export const STATUS_LABELS = {
  PENDING: "待确认",
  CONFIRMED: "已确认",
} as const;
