# 孩子开销账本

家庭两人用的孩子开销记账网站：一方记一笔（待确认），**由对方确认**后变为已确认，按月/按年统计金额与类别占比，支持导出 CSV。

线上地址：<https://kids-ledger.traesite.cn>（演示账号 `admin` / `123456`、`li` / `123456`）

## 规则

- 系统只允许 **2 位**家庭成员，名额已满时注册自动关闭；两人互为「对方用户」
- 记录状态：`PENDING 待确认` → `CONFIRMED 已确认`
- 只能确认**对方**的记录，不能确认自己创建的记录
- 只能编辑 / 删除**自己创建**且仍为「待确认」的记录
- 每条记录都会留下确认人与确认时间
- 对方打开「对方的开销」列表或点开记录详情即标记为「已浏览」，只记录第一次

## 技术栈

- **Next.js 14（App Router）+ TypeScript**
- **Tailwind CSS + shadcn/ui**（Button / Input / Label / Card / Badge / Table / Alert 等）
- 数据存在 Supabase（PostgreSQL），通过其 REST 接口读写（不引入 SDK）
- 表单写入走 **Server Actions**；CSV 导出走 **Route Handler**
- 登录态为 7 天有效的 HMAC 签名 Cookie（`node:crypto`）

## 目录

```
app/
  layout.tsx              根布局（全局样式、PWA、视口设置）
  page.tsx                首页跳转（未登录 → /login）
  globals.css             Tailwind + 主题变量
  manifest.ts             PWA 清单
  login/ register/        登录、注册（公开页面）
  (app)/                  受保护区域（含顶部导航 + 手机底部标签栏）
    layout.tsx            AppShell 壳层
    bills/                开销记录列表 / 新增 / 详情 / 编辑
    summary/              汇总（按月/按年、范围切换、下钻）
    password/             修改密码
  actions/                服务端 Server Actions（auth、bills）
  api/export/route.ts     CSV 导出
components/
  ui/                     shadcn/ui 基础组件
  app-shell.tsx           导航壳层（桌面顶部栏 + 手机底部标签栏）
  bills-table.tsx         记录列表（桌面表格 / 手机卡片）
  bill-form.tsx           记账表单
  summary-drill.tsx       汇总下钻（月份 → 成员 → 账目）
lib/
  env.ts constants.ts     环境变量与常量
  supabase.ts              Supabase REST 封装
  auth.ts                 密码哈希、会话、当前用户
  bills.ts summary.ts     业务逻辑与统计
  csv.ts                  CSV 生成
public/                   PWA 图标、favicon
```

## 本地运行

```bash
npm install
npm run dev          # 打开 http://127.0.0.1:3000
```

生产构建：

```bash
npm run build
npm run start
```

可选环境变量（不填则用内置默认值，见 `.env.example`）：

| 变量 | 说明 |
| --- | --- |
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_KEY` | Supabase 发布键 |
| `AUTH_SECRET` | 登录 Cookie 的签名密钥，生产环境务必换掉 |

## 功能

| 页面 | 路径 | 说明 |
| --- | --- | --- |
| 登录 / 注册 | `/login`、`/register` | 登录态为 7 天有效的签名 Cookie；已有 2 位成员时注册关闭 |
| 开销记录 | `/bills` | 我的 / 对方的 / 全家；按状态、月份、关键词筛选；编辑、删除、确认 |
| 记录详情 | `/bills/<id>` | 展示确认人与确认时间；对方可在此确认 |
| 记一笔 | `/bills/new` | 新增记录，默认「待确认」 |
| 编辑记录 | `/bills/<id>/edit` | 仅创建人、仅「待确认」状态可编辑 |
| 月度汇总 | `/summary` | 我的 / 对方 / 全家，按月或按年；状态分布、类别占比、逐级下钻、两种 CSV 导出 |

## 数据库

Supabase 两张表：`users`、`bills`，金额一律以**分**的整数存储（`amount_cents`）。

`bills` 关键字段：

- `status`：`PENDING` / `CONFIRMED`（带 check 约束）
- `confirmed_by_id`：确认人，外键指向 `users`
- `confirmed_at`：确认时间
- `viewed_by_id`：浏览人（对方点开记录详情时写入）
- `viewed_at`：首次浏览时间，只记第一次
