export const EXPENSE_CATEGORIES = [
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

export const BILL_STATUS = {
  DRAFT: "草稿",
  SUBMITTED: "已提交",
  MERGED: "已合并",
} as const;

export type BillStatus = keyof typeof BILL_STATUS;

export const COOKIE_NAME = "bm_session";
