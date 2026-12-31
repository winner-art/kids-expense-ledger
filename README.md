# 孩子开销账本

家庭两人用的孩子开销记账网站：一方记一笔（待确认），**由对方确认**后变为已确认，按月统计金额与类别占比，支持导出 CSV。

线上地址：<https://kids-ledger.traesite.cn>（演示账号 `admin` / `123456`、`li` / `123456`）

## 规则

- 系统只允许 **2 位**家庭成员，名额已满时注册自动关闭；两人互为「对方用户」
- 记录状态：`PENDING 待确认` → `CONFIRMED 已确认`
- 只能确认**对方**的记录，不能确认自己创建的记录
- 只能编辑 / 删除**自己创建**且仍为「待确认」的记录
- 每条记录都会留下确认人与确认时间
- 对方打开「对方的开销」列表或点开记录详情即标记为「已浏览」，只记录第一次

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
lib/csv.js        CSV 导出
lib/static.js     静态资源加载与样式拼接
lib/http.js       HTTP 响应与表单读取
views/layout.js   页面骨架、顶部导航、底部标签栏
views/pages.js    登录注册、开销列表、表单、详情页
views/summary.js  汇总统计、成员占比环形图、下钻明细
views/client.js   客户端脚本（标签页预取与异步切换）
static/css/       样式，按 01~04 顺序拼接后输出
package.json      包信息（无 dependencies）
```

## 本地运行

```bash
node server.js
# 打开 http://127.0.0.1:8000
```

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
| 登录 / 注册 | `/login`、`/register` | 登录态为 7 天有效的签名 Cookie；已有 2 位成员时注册关闭 |
| 开销记录 | `/bills` | 我的 / 对方的开销；按状态、月份、关键词筛选；编辑、删除、确认 |
| 记录详情 | `/bills/<id>` | 展示确认人与确认时间；对方可在此确认 |
| 记一笔 | `/bills/new` | 新增记录，默认「待确认」 |
| 编辑记录 | `/bills/<id>/edit` | 仅创建人、仅「待确认」状态可编辑 |
| 月度汇总 | `/summary` | 我的 / 全部，笔数与金额、状态分布、类别占比，两种 CSV 导出 |

## 数据库

Supabase 两张表：`users`、`bills`，金额一律以**分**的整数存储（`amount_cents`）。

`bills` 关键字段：

- `status`：`PENDING` / `CONFIRMED`（带 check 约束）
- `confirmed_by_id`：确认人，外键指向 `users`
- `confirmed_at`：确认时间
- `viewed_by_id`：浏览人（对方点开记录详情时写入）
- `viewed_at`：首次浏览时间，只记第一次
