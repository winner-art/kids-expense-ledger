import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

type SeedBill = {
  billNo: string;
  owner: "admin" | "li";
  period: string;
  category: string;
  yuan: number;
  remark: string;
  status: "DRAFT" | "SUBMITTED" | "MERGED";
};

// 单个孩子的日常开销示例（默认记在「孩子开销账本」中，无需选择孩子）
const bills: SeedBill[] = [
  // ===== 林妈妈（admin）的记录 =====
  // 2026-12 草稿：可演示「一键提交」
  {
    billNo: "K202612-0001",
    owner: "admin",
    period: "2026-12",
    category: "兴趣班",
    yuan: 1200,
    remark: "钢琴课 12 月学费",
    status: "DRAFT",
  },
  {
    billNo: "K202612-0002",
    owner: "admin",
    period: "2026-12",
    category: "玩具图书",
    yuan: 89.9,
    remark: "绘本与文具",
    status: "DRAFT",
  },
  // 2026-12 已提交：可演示「生成月度合并单」
  {
    billNo: "K202612-0004",
    owner: "admin",
    period: "2026-12",
    category: "学费托育",
    yuan: 1800,
    remark: "幼儿园保教费",
    status: "SUBMITTED",
  },
  {
    billNo: "K202612-0005",
    owner: "admin",
    period: "2026-12",
    category: "餐饮零食",
    yuan: 328,
    remark: "本月午餐、水果与牛奶",
    status: "SUBMITTED",
  },
  // 2026-11 历史数据：预置月度合并单，演示明细与防重复合并
  {
    billNo: "K202611-0001",
    owner: "admin",
    period: "2026-11",
    category: "衣物鞋帽",
    yuan: 245,
    remark: "冬季校服与运动鞋",
    status: "MERGED",
  },
  {
    billNo: "K202611-0002",
    owner: "admin",
    period: "2026-11",
    category: "兴趣班",
    yuan: 980,
    remark: "游泳课月卡",
    status: "MERGED",
  },
  {
    billNo: "K202611-0006",
    owner: "admin",
    period: "2026-11",
    category: "医疗健康",
    yuan: 156.8,
    remark: "儿童医院常规检查",
    status: "MERGED",
  },
  {
    billNo: "K202611-0007",
    owner: "admin",
    period: "2026-11",
    category: "日用洗护",
    yuan: 168.5,
    remark: "奶粉与纸尿裤",
    status: "MERGED",
  },

  // ===== 陈爸爸（li）的记录 =====
  {
    billNo: "K202612-0003",
    owner: "li",
    period: "2026-12",
    category: "亲子活动",
    yuan: 320,
    remark: "周末科技馆门票与餐饮",
    status: "DRAFT",
  },
  {
    billNo: "K202612-0006",
    owner: "li",
    period: "2026-12",
    category: "交通出行",
    yuan: 180,
    remark: "上下学接送与周末打车",
    status: "SUBMITTED",
  },
  {
    billNo: "K202611-0003",
    owner: "li",
    period: "2026-11",
    category: "学费托育",
    yuan: 1500,
    remark: "托育费",
    status: "MERGED",
  },
  {
    billNo: "K202611-0004",
    owner: "li",
    period: "2026-11",
    category: "餐饮零食",
    yuan: 268.5,
    remark: "午餐与零食",
    status: "MERGED",
  },
  {
    billNo: "K202611-0005",
    owner: "li",
    period: "2026-11",
    category: "玩具图书",
    yuan: 118,
    remark: "乐高补充包",
    status: "MERGED",
  },
];

async function main() {
  // 清空旧数据，保证 seed 可重复执行
  await prisma.bill.deleteMany();
  await prisma.billMerge.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = hashPassword("123456");
  const admin = await prisma.user.create({
    data: { username: "admin", passwordHash, displayName: "林妈妈" },
  });
  const li = await prisma.user.create({
    data: { username: "li", passwordHash, displayName: "陈爸爸" },
  });
  const users = { admin, li };

  for (const item of bills) {
    const submittedAt =
      item.status === "DRAFT"
        ? null
        : new Date(`${item.period}-15T10:00:00+08:00`);
    await prisma.bill.create({
      data: {
        billNo: item.billNo,
        period: item.period,
        category: item.category,
        amountCents: Math.round(item.yuan * 100),
        remark: item.remark,
        status: item.status,
        submittedAt,
        createdById: users[item.owner].id,
      },
    });
  }

  // 按「用户 + 月份」为已合并记录创建月度合并单（每人每月一张）
  const mergedBills = await prisma.bill.findMany({
    where: { status: "MERGED" },
    orderBy: { billNo: "asc" },
  });
  const groups = new Map<string, typeof mergedBills>();
  for (const bill of mergedBills) {
    const key = `${bill.createdById}||${bill.period}`;
    groups.set(key, [...(groups.get(key) || []), bill]);
  }

  for (const [key, group] of groups) {
    const [ownerId, period] = key.split("||");
    const totalCents = group.reduce((sum, b) => sum + b.amountCents, 0);
    const merge = await prisma.billMerge.create({
      data: {
        mergeNo: "TMP-SEED",
        period,
        totalCents,
        billCount: group.length,
        createdById: Number(ownerId),
        createdAt: new Date(`${period}-20T15:30:00+08:00`),
      },
    });
    await prisma.billMerge.update({
      where: { id: merge.id },
      data: { mergeNo: `M${period.replace("-", "")}-${String(merge.id).padStart(3, "0")}` },
    });
    await prisma.bill.updateMany({
      where: { id: { in: group.map((b) => b.id) } },
      data: { mergeId: merge.id },
    });
  }

  console.log(
    `✅ 示例数据写入完成：用户 2 个，开销记录 ${bills.length} 条，月度合并单 ${groups.size} 张`
  );
  console.log("   登录账号：admin / 123456（林妈妈）、li / 123456（陈爸爸）");
}

main()
  .catch((e) => {
    console.error("❌ 写入示例数据失败：", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
