# 孩子开销账本（中文界面）

一个面向家庭**单个孩子**日常开销的简单记账网站：记一笔、一键提交、按月份生成月度开销合并单，并按月统计金额与开销类别分布，支持导出 CSV。系统默认只管理这一个孩子的开销，无需在每笔记录中选择孩子。

## 技术栈

- Next.js 15（App Router）+ React 19 + TypeScript
- Tailwind CSS 3
- Prisma 6 + Supabase PostgreSQL（云端托管数据库，数据跨设备同步）
- Zod 参数校验、Node.js 原生 `crypto` 密码哈希与签名 Cookie 会话

## 快速开始

环境要求：Node.js 18.18+（推荐 20 / 22）、npm。

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（复制 .env.example 为 .env 并填写自己的值）
#    DATABASE_URL="postgresql://postgres:密码@db.tkrolqqrrkjqpqcqasnf.supabase.co:5432/postgres"
#    AUTH_SECRET="任意随机字符串"
#    DATABASE_URL 在 Supabase 控制台 → Project Settings → Database → Connection string（URI）中获取

# 3. 同步数据库结构并写入示例数据
npm run db:push
npm run db:seed

# 4. 启动开发服务器
npm run dev
```

浏览器打开 <http://localhost:3000>。

**示例登录账号：`admin` / `123456`（林妈妈）、`li` / `123456`（陈爸爸）**。也可在登录页点击「立即注册」添加家庭成员账号，注册后自动登录。每位家庭成员拥有自己的开销记录与合并单，操作互相隔离，同时可以查看其他家庭成员的记录和合并单详情（只读）。

生产构建：

```bash
npm run build
npm run start
```

重置演示数据（清空并重新写入示例记录与合并单）：

```bash
npm run db:reset
```

查看数据库：`npm run db:studio`

## 开销类别

`餐饮零食`、`学费托育`、`兴趣班`、`衣物鞋帽`、`玩具图书`、`医疗健康`、`交通出行`、`日用洗护`、`亲子活动`、`其他`。

类别常量定义在 `src/lib/constants.ts` 的 `EXPENSE_CATEGORIES`，可按家庭习惯直接增删。

## 功能说明

| 页面 | 路径 | 功能 |
| --- | --- | --- |
| 登录 | `/login` | 用户名密码登录，7 天有效期的 HttpOnly 签名 Cookie |
| 注册 | `/register` | 自助注册家庭成员账号（用户名、显示名、密码），注册后自动登录 |
| 开销记录 | `/bills` | 分为「我的开销（可操作）」与「他人开销（只读）」两个标签；支持按状态/月份/关键词筛选、单条提交、**一键提交我的草稿**、删除草稿 |
| 记录详情 | `/bills/[id]` | 任意登录用户可查看任意开销记录详情；仅创建人可见提交/删除按钮 |
| 记一笔 | `/bills/new` | 填写月份、开销类别、金额、备注；自动归属当前用户，可保存草稿或直接「保存并一键提交」 |
| 月度合并单 | `/merges` | 分为「我的合并单」与「他人合并单（只读）」；**一键生成我的月度合并单**：按月份汇总自己已提交的记录，每人每月一张，已合并月份自动跳过 |
| 合并单详情 | `/merges/[id]` | 任意登录用户可查看该月明细与合计金额，可导出明细 CSV |
| 月度汇总 | `/summary` | 可切换「我的开销汇总」与「全部家庭成员汇总（只读）」，按月统计开销笔数、总金额、状态分布、**按开销类别分布（含占比）**，支持导出按类别汇总 CSV 或当月明细 CSV |

### 用户隔离与只读规则

- 每个用户只能**提交、删除、合并自己创建的开销记录**；尝试操作他人记录的 API 会返回 `403`。
- 任意登录用户都能查看**他人的开销记录详情**（`/bills/[id]`）和**合并单详情**（`/merges/[id]`），但界面标注只读且不显示操作按钮。
- 合并单按「用户 + 月份」唯一，每人每月一张；不同家庭成员可以各自独立合并，互不阻塞。

### 记录状态流转

```
草稿 DRAFT  ──(单条提交 / 一键提交我的草稿)──▶  已提交 SUBMITTED
                                                    │
                                            (按月份合并，每人每月一张)
                                                    ▼
                                              已合并 MERGED ──▶ 关联合并单 BillMerge
```

- 仅「已提交」记录可参与合并；合并后状态变为「已合并」并关联合并单。
- `BillMerge` 上的唯一约束 `@@unique([createdById, period])` + 合并服务前置检查，**确保同一用户同一月份不会重复合并**；再次点击生成时会跳过已有合并单的月份并给出提示。
- 月度汇总口径为所选范围内的当月记录（含草稿、已提交、已合并），提供按开销类别统计与当月明细导出。
- CSV 导出带 UTF-8 BOM，可直接用 Excel 打开不乱码。

## 数据库结构

数据库为 Supabase PostgreSQL，表结构由 `prisma/schema.prisma` 定义并通过 `npm run db:push` 同步。金额统一以 **分（整数）** 存储（`amountCents` / `totalCents`），避免浮点精度误差，界面按元显示。

### User（家庭成员用户）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | Int PK | 自增主键 |
| `username` | String UNIQUE | 登录用户名 |
| `passwordHash` | String | `salt:scryptHash` 密码哈希 |
| `displayName` | String | 显示名称 |
| `createdAt` | DateTime | 创建时间 |

### Bill（开销记录）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | Int PK | 自增主键 |
| `billNo` | String UNIQUE | 记录编号，如 `K202612-0001` |
| `period` | String | 月份 `YYYY-MM`，索引 `(period)` |
| `category` | String | 开销类别，如「兴趣班」「餐饮零食」 |
| `amountCents` | Int | 金额（分） |
| `remark` | String? | 备注 |
| `status` | String | `DRAFT` / `SUBMITTED` / `MERGED`，默认 `DRAFT` |
| `submittedAt` | DateTime? | 提交时间 |
| `mergeId` | Int? FK | 所属月度合并单 |
| `createdById` | Int FK | 记录人 |
| `createdAt` / `updatedAt` | DateTime | 创建/更新时间 |

### BillMerge（月度开销合并单）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | Int PK | 自增主键 |
| `mergeNo` | String UNIQUE | 合并单号，如 `M202612-001` |
| `period` | String | 月份 |
| `totalCents` | Int | 合并合计金额（分） |
| `billCount` | Int | 明细笔数 |
| `createdById` | Int FK | 生成人 |
| `createdAt` | DateTime | 生成时间 |

**关键约束：`@@unique([createdById, period])`** —— 数据库层面禁止同一用户在同一月份生成两张合并单，同时允许不同家庭成员各自独立合并。

## 示例数据

执行 `npm run db:seed` 后包含 2 个家庭成员、13 条开销记录、2 张预置月度合并单，覆盖 2026-11 与 2026-12，类别包括餐饮零食、学费托育、兴趣班、衣物鞋帽、玩具图书、医疗健康、交通出行、日用洗护、亲子活动等：

- `admin`（林妈妈）：8 条记录（2 草稿、2 已提交、4 已合并），2026-11 有 1 张预置合并单
- `li`（陈爸爸）：5 条记录（1 草稿、1 已提交、3 已合并），2026-11 有 1 张预置合并单
- 两人的 2026-12 都留有草稿与已提交记录，可直接体验提交与生成月度合并单

建议体验顺序：以 `admin` 登录 → 开销记录「一键提交我的草稿」→ 切换到「他人开销（只读）」并点开一条 `li` 的记录查看详情（尝试操作会被 403 拦截）→ 月度合并单「一键生成我的月度合并单」（再次点击观察防重复合并提示）→ 查看他人的合并单明细并导出 CSV → 月度汇总切换「我的 / 全部」，查看按类别分布并导出按类别汇总或当月明细 CSV；再用 `li` 登录对比两侧数据。

## 主要 API

| 方法与路径 | 说明 |
| --- | --- |
| `POST /api/auth/login`、`POST /api/auth/register`、`POST /api/auth/logout`、`GET /api/auth/me` | 登录 / 注册 / 退出 / 当前用户 |
| `GET /api/bills`、`POST /api/bills` | 开销记录列表（返回 `myBills` / `otherBills` 及各自统计，支持状态/月份/关键词筛选）、新增记录 |
| `GET /api/bills/[id]` | 任意记录详情（只读，返回 `isOwner`） |
| `PATCH /api/bills/[id]/submit`、`POST /api/bills/submit-all` | 提交自己的单条记录、一键提交自己的全部草稿 |
| `DELETE /api/bills/[id]` | 删除自己的草稿记录 |
| `GET /api/merges`、`POST /api/merges` | 合并单列表（返回 `myMerges` / `otherMerges`）、生成自己的月度合并单 |
| `GET /api/merges/[id]`、`GET /api/merges/[id]/export` | 合并单详情（返回 `isOwner`）、明细 CSV |
| `GET /api/summary?month=YYYY-MM&scope=mine\|all`、`GET /api/summary/export?month=YYYY-MM&scope=...&group=category\|detail` | 月度汇总数据、按类别汇总或当月明细 CSV（默认 `scope=mine`、`group=category`） |

所有业务接口均需登录，未登录返回 `401`；尝试提交/删除/合并他人记录返回 `403`。

## 目录结构

```
├── prisma/
│   ├── schema.prisma       # 数据模型
│   └── seed.ts             # 示例数据
├── src/
│   ├── app/
│   │   ├── (app)/          # 需登录的页面：bills、bills/[id]、bills/new、merges、merges/[id]、summary
│   │   ├── login/          # 登录页
│   │   ├── register/       # 注册页
│   │   ├── api/            # 后端接口
│   │   └── layout.tsx
│   ├── components/         # AppShell、StatusBadge
│   └── lib/                # Prisma、鉴权、业务逻辑、格式化、开销类别常量
├── .env / .env.example
├── Dockerfile / docker-compose.yml   # 自有域名部署（Docker）
├── deploy/setup.sh                   # Ubuntu 云服务器一键部署脚本
├── deploy/nginx.conf.example         # Nginx 反向代理示例
└── README.md
```

## 自有域名部署（Docker + Nginx + HTTPS）

适合绑定 `https://kidsledger.com` 这类完全干净的自有域名，数据保存在服务器本地并持久化。

1. 注册域名（推荐简短好记的 `kidsledger.com`，备选 `baobaozhangben.com`），并把 `@` 与 `www` 的 A 记录指向你的云服务器公网 IP。
2. 准备一台 Ubuntu 22.04/24.04 云服务器（开放 80、443 端口），把本项目代码上传到服务器。
3. 执行一键脚本（域名与证书通知邮箱换成自己的）：

```bash
sudo bash deploy/setup.sh kidsledger.com you@example.com
```

脚本会自动安装 Docker / Nginx / Certbot、生成随机的 `AUTH_SECRET`、构建并启动容器、配置反向代理并申请免费 HTTPS 证书。完成后访问 `https://kidsledger.com` 即可。

- 数据库在 Supabase 云端，备份可在 Supabase 控制台使用 Database Backups，或定期在「月度汇总」页导出 CSV。
- `.env` 中的 `DATABASE_URL` 需填写 Supabase 的 PostgreSQL 连接串（含数据库密码），切勿提交到仓库。
- 自定义登录密钥在 `.env` 的 `AUTH_SECRET`，首次部署自动生成；容器启动时会执行 `prisma db push`，且仅在用户表为空时写入示例数据。
- 如不使用一键脚本，可手动执行 `docker compose up -d --build`，再自行配置 Nginx 指向 `127.0.0.1:3000`。
