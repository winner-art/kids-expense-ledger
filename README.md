# 孩子开销账本

面向家庭**单个孩子**开销的记账网站：记一笔 → 提交 → 按月生成合并单 → 按月统计金额与类别占比，支持导出 CSV。

线上地址：<https://kids-ledger.traesite.cn>（演示账号 `admin` / `123456`、`li` / `123456`）

## 技术栈

- Node.js 20，**零依赖**：只用 `http` / `crypto` / `fs` 内置模块，没有 npm 包
- 服务端直接拼 HTML 返回，无前端构建
- 数据存在 Supabase（PostgreSQL），通过其 REST 接口读写

## 目录

```
server.js        全部代码：路由、页面、鉴权、业务逻辑、CSV 导出
package.json     包信息（无 dependencies）
static/style.css 样式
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
| 登录 / 注册 | `/login`、`/register` | 登录态为 7 天有效的签名 Cookie |
| 开销记录 | `/bills` | 我的（可操作）/ 他人（只读）；按状态、月份、关键词筛选；提交、一键提交、删草稿 |
| 记录详情 | `/bills/<id>` | 任意登录用户可看，仅创建人可提交/删除 |
| 记一笔 | `/bills/new` | 保存草稿，或保存并提交 |
| 月度合并单 | `/merges` | 一键生成我的合并单，他人合并单只读 |
| 合并单详情 | `/merges/<id>` | 明细 + 合计，可导出 CSV |
| 月度汇总 | `/summary` | 我的 / 全部，笔数与金额、状态分布、类别占比，两种 CSV 导出 |

状态流转：`DRAFT 草稿 → SUBMITTED 已提交 → MERGED 已合并`。只有「已提交」能参与合并；合并单按「用户 + 月份」唯一，重复生成会自动跳过。

## 数据库

Supabase 三张表：`users`、`bills`、`bill_merges`，金额一律以**分**的整数存储（`amount_cents` / `total_cents`），关键约束是 `bill_merges` 上的 `unique (created_by_id, period)`。
