# 孩子开销账本

家庭多人共用的孩子开销记账网站：谁都可以注册，加入同一个「家庭」后共用一套账本；一方记一笔（待确认），**由家里的其他人确认**后变为已确认，按月/年统计金额与成员占比，支持导出 CSV。

线上地址：<https://kids-ledger.traesite.cn>（演示账号 `admin` / `123456`、`li` / `123456`）

## 规则

- 注册**开放**，人数不限；注册后先创建家庭（生成邀请码）或输入家人的邀请码加入，才能记账
- 一个用户同一时间只属于一个家庭，退出后账目仍留在原家庭
- 记录状态：`PENDING 待确认` → `CONFIRMED 已确认`
- 只能确认**同家庭、别人记的**记录；同一个人确认即完成，留下确认人与确认时间
- 只能编辑 / 删除**自己创建**且仍为「待确认」的记录
- 打开别人的记录详情算「看过」，列表显示「x/y 人已看」，每人每笔只记一次

## 技术栈

- Node.js 20，**零依赖**：只用 `http` / `crypto` / `fs` 内置模块，没有 npm 包
- 服务端直接拼 HTML 返回，无前端构建
- 样式拆分在 `static/css/`，启动时按文件名顺序拼接成一份，浏览器仍只请求 `/static/style.css`
- 数据存在 Supabase（PostgreSQL），通过其 REST 接口读写

## 目录

```
server.js         启动入口与 HTTP 路由
lib/config.js     环境变量与常量
lib/util.js       通用工具（转义、金额、时区时间、月份）
lib/db.js         Supabase REST 访问
lib/store.js      数据缓存与成员/账单读取
lib/auth.js       密码哈希与会话 Cookie
lib/bills.js      账单业务逻辑与汇总统计
lib/family.js     家庭组：创建、邀请码、加入、退出
lib/csv.js        CSV 导出
lib/static.js     静态资源加载与样式拼接
lib/http.js       HTTP 响应与表单读取
views/layout.js   页面骨架、顶部导航、底部标签栏
views/pages.js    登录注册、开销列表、表单、详情页
views/summary.js  汇总统计、成员占比环形图、下钻明细
views/family.js   我的家庭：邀请码、成员、退出
views/client.js   客户端脚本（标签页预取与异步切换）
static/css/       样式，按 01~04 顺序拼接后输出
db/               数据库迁移脚本（Supabase SQL Editor 执行）
package.json      包信息（无 dependencies）
```

## 本地运行

```bash
node server.js
# 打开 http://127.0.0.1:8000
```

想不连 Supabase、直接用本地数据库看效果：

```bash
# Windows PowerShell
$env:LOCAL_DB='1'; node server.js
# macOS / Linux
LOCAL_DB=1 node server.js
```

数据存在 `.local-db/data.json`（已加入 .gitignore），首次运行自动写入演示数据：

| 账号 | 密码 | 说明 |
| --- | --- | --- |
| `mama` | `123456` | 妞妞家成员，有几笔 2027-01 的账 |
| `baba` | `123456` | 妞妞家成员，可确认妈妈的记录 |
| `xiaoming` | `123456` | 还没加入家庭，用来体验建家 / 邀请码 |

想清空重来：启动前加 `LOCAL_DB_RESET=1`，或直接删除 `.local-db` 目录。

可选环境变量（不填则用内置默认值）：

| 变量 | 说明 |
| --- | --- |
| `PORT` | 监听端口，默认 8000 |
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_KEY` | Supabase 发布键 |
| `AUTH_SECRET` | 登录 Cookie 的签名密钥，生产环境务必换掉 |

## 功能

| 页面 | 路径 | 说明 |
| --- | --- | --- |
| 登录 / 注册 | `/login`、`/register` | 登录态为 7 天有效的签名 Cookie；注册完全开放 |
| 我的家庭 | `/family` | 创建家庭、展示邀请码、成员列表、退出家庭 |
| 开销记录 | `/bills` | 本家庭全部记录；按状态、月份筛选；编辑、删除、确认 |
| 记录详情 | `/bills/<id>` | 展示确认人与确认时间；对方可在此确认 |
| 记一笔 | `/bills/new` | 新增记录，默认「待确认」 |
| 编辑记录 | `/bills/<id>/edit` | 仅创建人、仅「待确认」状态可编辑 |
| 开销汇总 | `/summary` | 按月 / 按年 / 按月区间；成员开销占比环形图、成员开销统计下钻，两种 CSV 导出 |

## 数据库

Supabase 四张表：`users`、`bills`、`families`、`bill_views`，金额一律以**分**的整数存储（`amount_cents`）。

多用户改造需要先执行 `db/migration-family.sql`（建表、加 `family_id`、把历史数据归入同一个家庭）。

`users` 关键字段：

- `family_id`：所属家庭，为空表示还没加入任何家庭

`families` 关键字段：

- `invite_code`：8 位邀请码，家人凭它加入

`bill_views` 关键字段：

- `bill_id` + `user_id`：谁看过哪笔账，唯一约束保证每人每笔只有一条

`bills` 关键字段：

- `family_id`：所属家庭，列表与汇总只取本家庭的数据
- `status`：`PENDING` / `CONFIRMED`（带 check 约束）
- `confirmed_by_id`：确认人，外键指向 `users`
- `confirmed_at`：确认时间
- `viewed_by_id` / `viewed_at`：旧版两人模式留下的字段，现已改用 `bill_views` 表
