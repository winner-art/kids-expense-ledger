/**
 * 孩子开销账本 · Node.js 零依赖版
 *
 * 只用 Node 内置模块（http / crypto / fs），数据通过 Supabase REST 接口读写，
 * 因此部署时不需要安装任何 npm 依赖。
 *
 * 本地运行：node server.js
 *
 * 文件分工：
 *   lib/config.js  环境变量与常量
 *   lib/util.js    通用工具
 *   lib/db.js      Supabase REST
 *   lib/store.js   数据缓存与公共读取
 *   lib/auth.js    会话与密码
 *   lib/bills.js   账单业务逻辑
 *   lib/csv.js     CSV 导出
 *   lib/static.js  静态资源与样式拼接
 *   lib/http.js    HTTP 响应与表单
 *   views/         页面模板（layout / pages / summary / client）
 */

const http = require("node:http");
const { PORT, HOST, MAX_USERS, COOKIE_NAME } = require("./lib/config");
const { q, ServiceError, money, currentMonth, normalizeMonth } = require("./lib/util");
const { rest } = require("./lib/db");
const { hashPassword, verifyPassword, currentUser } = require("./lib/auth");
const { listUsers, invalidateUsers } = require("./lib/store");
const {
  listBills,
  getBill,
  createBill,
  updateBill,
  deleteBill,
  markViewed,
  markAllViewed,
  confirmBill,
  parseScope,
  getSummary,
} = require("./lib/bills");
const { categoryCsv, monthlyDetailCsv } = require("./lib/csv");
const { assets, loadCss, loadFavicon, loadIcons } = require("./lib/static");
const { send, redirect, sendCsv, setSession, readForm, flashOf } = require("./lib/http");
const { layout } = require("./views/layout");
const {
  loginPage,
  registerPage,
  registerClosedPage,
  billsPage,
  billFormPage,
  passwordPage,
  billDetailPage,
} = require("./views/pages");
const { summaryPage, memberRowsHtml, billRowsHtml } = require("./views/summary");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://local");
  const pathname = url.pathname;
  const method = req.method;
  const flash = flashOf(url);

  try {
    if (pathname === "/static/style.css") {
      // 带版本号访问，可以放心让浏览器缓存
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      return res.end(assets.css);
    }

    if (pathname === "/favicon.svg") {
      if (!assets.favicon) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400" });
      return res.end(assets.favicon);
    }

    if (pathname === "/favicon.ico") {
      res.writeHead(302, { Location: "/favicon.svg" });
      return res.end();
    }

    if (pathname === "/manifest.webmanifest") {
      res.writeHead(200, {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      });
      return res.end(assets.manifest);
    }

    if (assets.icons.has(pathname)) {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" });
      return res.end(assets.icons.get(pathname));
    }

    const user = await currentUser(req);

    if (pathname === "/healthz") {
      return send(res, 200, "ok");
    }

    if (pathname === "/") {
      return redirect(res, user ? "/bills" : "/login");
    }

    if (pathname === "/login") {
      if (user) return redirect(res, "/bills");
      if (method === "POST") {
        const form = await readForm(req);
        const username = String(form.get("username") || "").trim();
        const password = String(form.get("password") || "");
        const rows = await rest("users", q([["select", "*"], ["username", `eq.${username}`]]));
        if (rows.length && verifyPassword(password, rows[0].password_hash)) {
          res.writeHead(302, { Location: "/bills", ...setSession(res, rows[0].id) });
          return res.end();
        }
        return send(res, 200, layout(null, "", loginPage("用户名或密码不正确"), flash));
      }
      return send(res, 200, layout(null, "", loginPage(null), flash));
    }

    if (pathname === "/register") {
      if (user) return redirect(res, "/bills");
      const users = await listUsers();
      const closed = users.length >= MAX_USERS;
      if (method === "POST") {
        if (closed) {
          return send(res, 200, layout(null, "", registerClosedPage(users.length), flash));
        }
        const form = await readForm(req);
        const username = String(form.get("username") || "").trim();
        const displayName = String(form.get("display_name") || "").trim();
        const password = String(form.get("password") || "");
        let error = null;
        if (username.length < 3 || username.length > 20) error = "用户名长度需为 3-20 个字符";
        else if (!displayName) error = "请填写显示名称";
        else if (password.length < 6) error = "密码至少 6 位";
        else {
          const existing = await rest("users", q([["select", "id"], ["username", `eq.${username}`]]));
          if (existing.length) error = "该用户名已被使用";
        }
        if (error) return send(res, 200, layout(null, "", registerPage(error), flash));
        // 插入前再确认一次名额，避免并发注册超过上限
        const latest = await listUsers();
        if (latest.length >= MAX_USERS) {
          return send(res, 200, layout(null, "", registerClosedPage(latest.length), flash));
        }
        const rows = await rest("users", "", {
          method: "POST",
          prefer: "return=representation",
          body: { username, display_name: displayName, password_hash: hashPassword(password) },
        });
        invalidateUsers();
        res.writeHead(302, { Location: "/bills?flash=" + encodeURIComponent("注册成功，已为你登录") + "&ft=ok", ...setSession(res, rows[0].id) });
        return res.end();
      }
      if (closed) return send(res, 200, layout(null, "", registerClosedPage(users.length), flash));
      return send(res, 200, layout(null, "", registerPage(null), flash));
    }

    if (!user) return redirect(res, "/login");

    // 页面允许浏览器短暂缓存，配合标签页预取实现秒开；有 flash 的跳转结果不缓存
    res.cacheable = method === "GET" && !url.searchParams.has("flash");

    if (pathname === "/logout" && method === "POST") {
      res.writeHead(302, {
        Location: "/login",
        "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      });
      return res.end();
    }

    if (pathname === "/password") {
      if (method === "GET") {
        return send(res, 200, layout(user, "", passwordPage(null), flash));
      }
      const form = await readForm(req);
      const current = String(form.get("current") || "");
      const next = String(form.get("next") || "");
      const confirm = String(form.get("confirm") || "");
      const rows = await rest("users", q([["select", "password_hash"], ["id", `eq.${user.id}`]]));
      let error = null;
      if (!rows.length || !verifyPassword(current, rows[0].password_hash)) error = "当前密码不正确";
      else if (next.length < 6) error = "新密码至少 6 位";
      else if (next !== confirm) error = "两次输入的新密码不一致";
      else if (next === current) error = "新密码不能与当前密码相同";
      if (error) return send(res, 200, layout(user, "", passwordPage(error), flash));
      await rest("users", q([["id", `eq.${user.id}`]]), {
        method: "PATCH",
        prefer: "return=minimal",
        body: { password_hash: hashPassword(next) },
      });
      return redirect(res, "/password", "密码已修改，下次登录请用新密码");
    }

    if (pathname === "/bills" && method === "GET") {
      const filters = {
        tab: url.searchParams.get("tab") === "others" ? "others" : "mine",
        status: url.searchParams.get("status") || "",
        period: url.searchParams.get("period") || currentMonth(),
      };
      const data = await listBills(user.id, filters);
      // 走进「对方的开销」就算浏览过对方的记录
      if (filters.tab === "others") await markAllViewed(user.id);
      return send(res, 200, layout(user, "bills", billsPage(data, filters), flash));
    }

    if (pathname === "/bills/new") {
      if (method === "GET") {
        return send(res, 200, layout(user, "new", billFormPage("记一笔", "/bills/new", {}, null), flash));
      }
      const form = await readForm(req);
      const payload = Object.fromEntries(form.entries());
      try {
        const bill = await createBill(user.id, payload);
        return redirect(res, `/bills?period=${bill.period}`, `已保存 ${bill.bill_no}，等待对方确认`);
      } catch (error) {
        if (error instanceof ServiceError) {
          return send(res, 200, layout(user, "new", billFormPage("记一笔", "/bills/new", payload, error.message), flash));
        }
        throw error;
      }
    }

    const billMatch = pathname.match(/^\/bills\/(\d+)(\/edit|\/confirm|\/delete)?$/);
    if (billMatch) {
      const id = Number(billMatch[1]);
      const action = billMatch[2];

      if (action === "/edit") {
        if (method === "GET") {
          try {
            const bill = await getBill(id);
            if (bill.created_by_id !== user.id) return redirect(res, "/bills", "只能编辑自己创建的开销记录", "error");
            if (bill.status !== "PENDING") return redirect(res, `/bills/${id}`, "该记录已被确认，不能再编辑", "error");
            return send(
              res,
              200,
              layout(user, "bills", billFormPage("编辑记录", `/bills/${id}/edit`, {
                period: bill.period,
                category: bill.category,
                amount: money(bill.amount_cents),
                remark: bill.remark || "",
              }, null), flash)
            );
          } catch (error) {
            if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
            throw error;
          }
        }
        const form = await readForm(req);
        const payload = Object.fromEntries(form.entries());
        try {
          await updateBill(id, user.id, payload);
          return redirect(res, `/bills?period=${payload.period}`, "记录已更新");
        } catch (error) {
          if (error instanceof ServiceError) {
            return send(res, 200, layout(user, "bills", billFormPage("编辑记录", `/bills/${id}/edit`, payload, error.message), flash));
          }
          throw error;
        }
      }

      if (action === "/confirm" && method === "POST") {
        try {
          await confirmBill(id, user.id);
          return redirect(res, "/bills?tab=others", "已确认");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }

      if (action === "/delete" && method === "POST") {
        try {
          await deleteBill(id, user.id);
          return redirect(res, "/bills", "记录已删除");
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }

      if (!action && method === "GET") {
        try {
          const bill = await markViewed(await getBill(id), user.id);
          return send(res, 200, layout(user, "bills", billDetailPage(bill, user), flash));
        } catch (error) {
          if (error instanceof ServiceError) return redirect(res, "/bills", error.message, "error");
          throw error;
        }
      }
    }

    // 汇总下钻：先按成员，再按成员的具体账目，均为点击时懒加载
    if (pathname === "/summary/drill" && method === "GET") {
      const scope = parseScope(url);
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'year' ? 'year' : modeParam === 'range' ? 'range' : 'month';
      const value =
        url.searchParams.get("value") || (mode === "year" ? currentMonth().slice(0, 4) : currentMonth());
      const summary = await getSummary(mode, value, scope, user.id);
      // 下钻内容是实时数据，禁止浏览器缓存，避免删改后还看到旧账目
      const noStore = { "Cache-Control": "no-store" };
      if (url.searchParams.get("level") === "bills") {
        const uid = Number(url.searchParams.get("uid"));
        return send(res, 200, billRowsHtml(summary.bills.filter((bill) => bill.created_by_id === uid)), noStore);
      }
      return send(res, 200, memberRowsHtml(summary, scope), noStore);
    }

    if (pathname === "/summary" && method === "GET") {
      const scope = "all";
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'year' ? 'year' : modeParam === 'range' ? 'range' : 'month';
      let value;
      if (mode === 'range') {
        let from = normalizeMonth(url.searchParams.get('from'), currentMonth().slice(0, 4) + '-01');
        let to = normalizeMonth(url.searchParams.get('to'), currentMonth());
        if (from > to) {
          const swap = from;
          from = to;
          to = swap;
        }
        value = from + '~' + to;
      } else {
        const fallback = mode === 'year' ? currentMonth().slice(0, 4) : currentMonth();
        value = url.searchParams.get('value') || url.searchParams.get('month') || fallback;
      }
      let summary = await getSummary(mode, value, scope, user.id);
      if (mode !== 'range' && !summary.options.includes(value) && summary.options.length) {
        summary = await getSummary(mode, summary.options[0], scope, user.id);
      }
      return send(res, 200, layout(user, "summary", summaryPage(summary, scope), flash));
    }

    if (pathname === "/summary/export" && method === "GET") {
      const scope = parseScope(url);
      const modeParam = url.searchParams.get('mode');
      const mode = modeParam === 'month' ? 'month' : modeParam === 'range' ? 'range' : 'year';
      const fallback = mode === 'range' ? currentMonth() + '~' + currentMonth() : mode === 'year' ? currentMonth().slice(0, 4) : currentMonth();
      const value = url.searchParams.get("value") || url.searchParams.get("month") || fallback;
      const summary = await getSummary(mode, value, scope, user.id);
      if (url.searchParams.get("group") === "detail") {
        return sendCsv(res, monthlyDetailCsv(summary.bills), `bills-${value}-${scope}.csv`);
      }
      return sendCsv(res, categoryCsv(summary), `summary-${value}-${scope}.csv`);
    }

    return send(res, 404, layout(user, "", `<div class="auth"><h1>404</h1><p class="muted">页面不存在</p><a class="btn primary" href="/bills">回到开销记录</a></div>`));
  } catch (error) {
    console.error("请求处理失败：", error);
    return send(
      res,
      500,
      layout(null, "", `<div class="auth"><h1>500</h1><p class="muted">服务器开小差了，请稍后重试</p><a class="btn primary" href="/bills">回到开销记录</a></div>`)
    );
  }
});

loadCss();
loadFavicon();
loadIcons();
server.listen(PORT, HOST, () => {
  console.log(`孩子开销账本已启动：http://${HOST}:${PORT}`);
});