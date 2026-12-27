const { PrismaClient } = require("@prisma/client");
const { execSync } = require("child_process");

async function main() {
  const prisma = new PrismaClient();
  try {
    const count = await prisma.user.count();
    if (count === 0) {
      console.log("[cloud] 数据库为空，写入示例数据...");
      execSync("npm run db:seed", { stdio: "inherit" });
    } else {
      console.log(`[cloud] 已有 ${count} 个用户，跳过示例数据写入`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("[cloud] 初始化检查失败：", err);
  process.exit(1);
});
