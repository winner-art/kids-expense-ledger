/** 页面：登录注册、开销列表、表单、详情 */
const { CATEGORIES, MAX_USERS, STATUS_LABELS } = require("../lib/config");
const { esc, money, shortTime, currentMonth } = require("../lib/util");
function authPage(title, fields, button, footer, error) {
  return `<div class="auth"><h1>${esc(title)}</h1>
${error ? `<div class="flash error">${esc(error)}</div>` : ""}
<form method="post" class="stack">${fields}
<button class="btn primary" type="submit">${esc(button)}</button></form>
<p class="muted">${footer}</p></div>`;
}

const loginPage = (error) =>
  authPage(
    "孩子开销账本",
    `<label>用户名<input name="username" autocomplete="username" required autofocus></label>
     <label>密码<input name="password" type="password" autocomplete="current-password" required></label>`,
    "登录",
    `还没有账号？<a href="/register">立即注册</a>`,
    error
  );

const registerPage = (error) =>
  authPage(
    "注册家庭成员",
    `<label>用户名<input name="username" required minlength="3" maxlength="20"></label>
     <label>显示名称<input name="display_name" required maxlength="20" placeholder="例如：林妈妈"></label>
     <label>密码<input name="password" type="password" required minlength="6"></label>`,
    "注册并登录",
    `已有账号？<a href="/login">去登录</a>`,
    error
  );

const registerClosedPage = (count) => `<div class="auth">
  <h1>注册已关闭</h1>
  <div class="flash warn">本系统仅供 ${MAX_USERS} 位家庭成员使用，当前已有 ${count} 位成员。</div>
  <p class="muted">两位成员互为对方用户，可查看并确认对方记录。请使用已有账号登录。</p>
  <p style="margin-top:20px"><a class="btn primary" href="/login">去登录</a></p>
</div>`;

// 我的开销里额外显示对方是否点开看过这条记录
function statusCell(bill, tab) {
  const badge = `<span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span>`;
  if (tab !== "mine") return badge;
  const seen = bill.viewed_at
    ? `<span class="seen on">已浏览</span>`
    : `<span class="seen">未浏览</span>`;
  return `<span class="status-cell">${badge}${seen}</span>`;
}

function billsPage(data, filters) {
  const tab = filters.tab;
  const rows = tab === "others" ? data.otherBills : data.myBills;
  const stats = tab === "others" ? data.otherStats : data.myStats;
  const otherName = data.otherUser ? data.otherUser.display_name : "对方用户";
  const cards = [
    { label: "总数", value: stats.totalCount, sub: `${money(stats.totalCents)} 元`, filter: "" },
    {
      label: "待确认",
      value: stats.pendingCount,
      sub: tab === "mine" ? "等待对方确认" : "待你确认",
      filter: "PENDING",
    },
    { label: "已确认", value: stats.confirmedCount, sub: "双方已核对", filter: "CONFIRMED" },
  ];
  const tabQuery = (tab) =>
    `/bills?tab=${tab}` + (filters.status ? `&status=${encodeURIComponent(filters.status)}` : "");

  const opsOf = (bill) => {
    if (tab === "mine") {
      return bill.status === "PENDING"
        ? `<a class="btn small" href="/bills/${bill.id}/edit">编辑</a>
           <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条记录？');"><button class="btn small danger" type="submit">删除</button></form>`
        : "";
    }
    if (tab === "others" && bill.status === "PENDING") {
      return `<form method="post" action="/bills/${bill.id}/confirm" onsubmit="return confirm('确认这条记录无误？');"><button class="btn small primary" type="submit">确认</button></form>`;
    }
    return "";
  };

  const body = rows.length
    ? rows
        .map(
          (bill) => `<tr>
        <td data-label="编号"><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
        <td data-label="月份">${esc(bill.period)}</td>
        <td data-label="类别">${esc(bill.category)}</td>
        <td class="num" data-label="金额(元)">${money(bill.amount_cents)}</td>
        <td data-label="状态">${statusCell(bill, tab)}</td>
        <td data-label="确认人">${esc(bill.confirmer_name || "—")}</td>
        <td class="remark" data-label="备注" title="${esc(bill.remark || "")}">${esc(bill.remark || "—")}</td>
        <td class="ops">${opsOf(bill)}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="8" class="empty">本月还没有记录</td></tr>`;

  return `
<div class="page-head"><h1>开销记录(当前月)</h1><a class="btn primary" href="/bills/new">+ 记一笔</a></div>
${
  tab === "mine" && data.otherStats.pendingCount
    ? `<div class="inline-action"><a class="btn" href="/bills?tab=others&status=PENDING">${esc(otherName)}有 ${data.otherStats.pendingCount} 条记录待你确认 →</a></div>`
    : ""
}
<div class="tabs">
  <a href="${tabQuery("mine")}" class="${tab === "mine" ? "active" : ""}">我的开销（${data.myStats.totalCount}）</a>
  <a href="${tabQuery("others")}" class="${tab === "others" ? "active" : ""}">${esc(otherName)}的开销（${data.otherStats.totalCount}）</a>
</div>
<div class="cards">${cards
    .map(
      (card) => `<a class="card-stat ${filters.status === card.filter ? "on" : ""}"
      href="/bills?tab=${filters.tab}&status=${card.filter}${filters.period ? `&period=${filters.period}` : ""}">
      <div class="label">${card.label}</div><div class="value">${card.value}</div><div class="sub">${card.sub}</div></a>`
    )
    .join("")}</div>
<div class="panel"><table class="cards-m bills-table">
  <thead><tr><th>编号</th><th>月份</th><th>类别</th><th class="num">金额(元)</th><th>状态</th><th>确认人</th><th>备注</th><th class="ops">操作</th></tr></thead>
  <tbody>${body}</tbody></table></div>`;
}

function billFormPage(title, action, bill, error) {
  return `
<div class="page-head"><h1>${esc(title)}</h1><a class="btn ghost" href="/bills">返回列表</a></div>
${error ? `<div class="flashes"><div class="flash error">${esc(error)}</div></div>` : ""}
<form method="post" action="${action}" class="panel form">
  <div class="grid-2">
    <label>月份<input type="month" name="period" value="${esc(bill.period || currentMonth())}" required></label>
    <label>开销类别<select name="category" required>${CATEGORIES.map(
      (item) => `<option value="${item}" ${bill.category === item ? "selected" : ""}>${item}</option>`
    ).join("")}</select></label>
  </div>
  <label>金额（元）<input name="amount" inputmode="decimal" placeholder="例如 68.50" value="${esc(bill.amount || "")}" required></label>
  <label>备注<textarea name="remark" rows="3" maxlength="500" placeholder="买了什么，可选">${esc(bill.remark || "")}</textarea></label>
  <div class="row-actions">
    <button class="btn primary" type="submit">保存</button>
  </div>
</form>`;
}

function passwordPage(error) {
  return `
<div class="page-head"><h1>修改密码</h1><a class="btn ghost" href="/bills">返回列表</a></div>
${error ? `<div class="flashes"><div class="flash error">${esc(error)}</div></div>` : ""}
<form method="post" action="/password" class="panel form">
  <label>当前密码<input type="password" name="current" required autocomplete="current-password"></label>
  <label>新密码<input type="password" name="next" required minlength="6" autocomplete="new-password" placeholder="至少 6 位"></label>
  <label>确认新密码<input type="password" name="confirm" required minlength="6" autocomplete="new-password"></label>
  <div class="row-actions">
    <button class="btn primary" type="submit">保存新密码</button>
  </div>
</form>`;
}

function billDetailPage(bill, user) {  const isOwner = bill.created_by_id === user.id;
  let actions = "";
  if (isOwner && bill.status === "PENDING") {
    actions = `<div class="row-actions">
  <a class="btn primary" href="/bills/${bill.id}/edit">编辑</a>
  <form method="post" action="/bills/${bill.id}/delete" onsubmit="return confirm('确定删除这条记录？');"><button class="btn danger" type="submit">删除</button></form>
</div>`;
  } else if (!isOwner && bill.status === "PENDING") {
    actions = `<div class="row-actions">
  <form method="post" action="/bills/${bill.id}/confirm" onsubmit="return confirm('确认这条记录无误？');"><button class="btn primary" type="submit">确认这条记录</button></form>
</div>`;
  } else if (!isOwner) {
    actions = `<p class="muted small">这条记录属于 ${esc(bill.creator_name)}，已由你确认，只能查看。</p>`;
  }

  return `
<div class="page-head"><h1>${esc(bill.bill_no)}</h1><a class="btn ghost" href="/bills">返回列表</a></div>
<div class="panel"><dl class="detail">
  <dt>月份</dt><dd>${esc(bill.period)}</dd>
  <dt>开销类别</dt><dd>${esc(bill.category)}</dd>
  <dt>金额</dt><dd class="money">${money(bill.amount_cents)} 元</dd>
  <dt>状态</dt><dd><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status] || bill.status}</span></dd>
  <dt>记录人</dt><dd>${esc(bill.creator_name)}</dd>
  <dt>确认人</dt><dd>${esc(bill.confirmer_name || "—")}</dd>
  <dt>确认时间</dt><dd>${esc(shortTime(bill.confirmed_at))}</dd>
  <dt>浏览状态</dt><dd>${
    bill.viewed_at
      ? `${isOwner ? "对方已浏览" : "你已浏览"} · ${esc(shortTime(bill.viewed_at))}`
      : isOwner
        ? "对方还没看过这条记录"
        : "未浏览"
  }</dd>
  <dt>备注</dt><dd>${esc(bill.remark || "—")}</dd>
  <dt>记录时间</dt><dd>${esc(shortTime(bill.created_at))}</dd>
</dl></div>
${actions}`;
}

module.exports = {
  authPage,
  loginPage,
  registerPage,
  registerClosedPage,
  statusCell,
  billsPage,
  billFormPage,
  passwordPage,
  billDetailPage,
};
