/** 页面：汇总统计、成员占比图、下钻明细 */
const { STATUS_LABELS } = require("../lib/config");
const { esc, money, currentMonth } = require("../lib/util");
const MEMBER_COLORS = [
  "#0b9e5a",
  "#2f9bd6",
  "#c9a227",
  "#8b5cf6",
  "#e07a5f",
  "#3d9970",
  "#7d8cc4",
  "#c46ba0",
  "#5b8c5a",
  "#9a6b3f",
];

// 按用户 id 固定配色，保证统计表与环形图颜色一致
function memberColorMap(rows) {
  const map = new Map();
  [...rows]
    .sort((a, b) => a.id - b.id)
    .forEach((row, index) => map.set(row.id, MEMBER_COLORS[index % MEMBER_COLORS.length]));
  return map;
}

// 按成员汇总（含待确认/已确认拆分）
function memberStats(summary) {
  const map = new Map();
  for (const bill of summary.bills) {
    if (!map.has(bill.created_by_id)) {
      map.set(bill.created_by_id, {
        id: bill.created_by_id,
        name: bill.creator_name,
        count: 0,
        totalCents: 0,
        pendingCount: 0,
        pendingCents: 0,
      });
    }
    const row = map.get(bill.created_by_id);
    row.count += 1;
    row.totalCents += bill.amount_cents;
    if (bill.status === "PENDING") {
      row.pendingCount += 1;
      row.pendingCents += bill.amount_cents;
    }
  }
  return [...map.values()].sort((a, b) => b.totalCents - a.totalCents);
}

// 成员开销统计：每位成员一行，点击条目展开该成员账目
function memberStatsHtml(summary, scope) {
  const rows = memberStats(summary);
  if (!rows.length) {
    return `<div class="panel"><h2>成员开销统计</h2><div class="empty">${esc(summary.label)} 没有记录</div></div>`;
  }
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const body = rows
    .map((row) => {
      const share = total ? (row.totalCents / total) * 100 : 0;
      return `<button class="drill-row" type="button" data-url="/summary/drill?level=bills&mode=${summary.mode}&value=${summary.value}&scope=${scope}&uid=${row.id}">
      <span class="drill-name">${esc(row.name)}<span class="member-sub">占比 ${share.toFixed(0)}% · 待确认 ${row.pendingCount} 笔 ${money(row.pendingCents)} 元</span></span>
      <span class="muted">${row.count} 笔</span>
      <span class="num">${money(row.totalCents)} 元</span>
      <span class="chev">›</span></button>`;
    })
    .join("");
  return `<div class="panel drill"><div class="panel-head"><h2>成员开销统计<span class="hint">点成员展开账目</span></h2></div><div>${body}</div></div>`;
}

// 成员开销占比环形图（替换原来的“类别占比”）
function memberShareHtml(summary) {
  const rows = memberStats(summary);
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  const colorOf = memberColorMap(rows);
  if (!rows.length || total === 0) {
    return `<div class="panel"><h2>成员开销占比</h2><div class="empty">${esc(summary.label)} 没有记录</div></div>`;
  }
  let acc = 0;
  const stops = rows
    .map((row) => {
      const from = acc;
      acc += (row.totalCents / total) * 100;
      return `${colorOf.get(row.id)} ${from.toFixed(2)}% ${acc.toFixed(2)}%`;
    })
    .join(", ");
  const legend = rows
    .map((row) => {
      const share = (row.totalCents / total) * 100;
      return `<li class="split-item">
      <span class="split-dot" style="background:${colorOf.get(row.id)}"></span>
      <span class="split-name">${esc(row.name)}</span>
      <span class="split-meta">${row.count} 笔 · ${money(row.totalCents)} 元</span>
      <span class="split-pct">${share.toFixed(0)}%</span>
    </li>`;
    })
    .join("");
  return `<div class="panel">
  <h2>成员开销占比</h2>
  <div class="split">
    <div class="donut" style="background:conic-gradient(${stops})">
      <div class="donut-hole">
        <span class="donut-label">合计</span>
        <span class="donut-value">${money(total)}</span>
        <span class="donut-label">元</span>
      </div>
    </div>
    <ul class="split-list">${legend}</ul>
  </div>
</div>`;
}

function summaryPage(summary, scope) {
  const isYear = summary.mode === "year";
  const isMonth = summary.mode === "month";
  const isRange = summary.mode === "range";
  const options = summary.options.length ? summary.options : [summary.value];
  const optionHtml = options
    .map((item) => `<option value="${item}" ${summary.value === item ? "selected" : ""}>${item}</option>`)
    .join("");

  return `
<div class="page-head"><h1>开销汇总</h1>
  <div class="row-actions">
    <a class="btn" href="/summary/export?mode=${summary.mode}&value=${summary.value}&scope=${scope}&group=category">按类别汇总 CSV</a>
    <a class="btn" href="/summary/export?mode=${summary.mode}&value=${summary.value}&scope=${scope}&group=detail">明细 CSV</a>
  </div>
</div>
<div class="range-card">
  <div class="seg">
    <a href="/summary?mode=month&value=${isMonth ? summary.value : (isRange ? summary.rangeTo : currentMonth())}&scope=${scope}" class="seg-item${isMonth ? " active" : ""}">按月</a>
    <a href="/summary?mode=year&value=${isYear ? summary.value : (isRange ? summary.rangeTo.slice(0, 4) : summary.value.slice(0, 4))}&scope=${scope}" class="seg-item${isYear ? " active" : ""}">按年</a>
    <a href="/summary?mode=range&from=${isRange ? summary.rangeFrom : (isYear ? summary.value + "-01" : summary.value)}&to=${isRange ? summary.rangeTo : (isYear ? summary.value + "-12" : summary.value)}&scope=${scope}" class="seg-item${isRange ? " active" : ""}">按区间</a>
  </div>
  <form class="range-form" method="get" action="/summary">
    <input type="hidden" name="mode" value="${summary.mode}">
    ${isRange
      ? `<div class="range-inputs"><input type="month" name="from" value="${summary.rangeFrom}"><span class="range-sep">至</span><input type="month" name="to" value="${summary.rangeTo}"></div>`
      : `<select class="range-select" name="value">${optionHtml}</select>`}
    <button class="btn primary" type="submit">查看</button>
  </form>
</div>
<div class="cards">
  <div class="card-stat"><div class="label">记录笔数</div><div class="value">${summary.totalBills}</div><div class="sub">${esc(summary.label)}</div></div>
  <div class="card-stat"><div class="label">总金额</div><div class="value">${money(summary.totalCents)}</div><div class="sub">元</div></div>
  <div class="card-stat"><div class="label">待确认</div><div class="value">${summary.breakdown.PENDING.count}</div><div class="sub">${money(summary.breakdown.PENDING.totalCents)} 元</div></div>
  <div class="card-stat"><div class="label">已确认</div><div class="value">${summary.breakdown.CONFIRMED.count}</div><div class="sub">${money(summary.breakdown.CONFIRMED.totalCents)} 元</div></div>
</div>
${memberShareHtml(summary)}
${memberStatsHtml(summary, scope)}
`;
}

// 按成员汇总行（点击后懒加载该成员的具体记录）
function memberRowsHtml(summary, scope) {
  const map = new Map();
  for (const bill of summary.bills) {
    if (!map.has(bill.created_by_id)) {
      map.set(bill.created_by_id, { id: bill.created_by_id, name: bill.creator_name, count: 0, totalCents: 0 });
    }
    const row = map.get(bill.created_by_id);
    row.count += 1;
    row.totalCents += bill.amount_cents;
  }
  const rows = [...map.values()].sort((a, b) => b.totalCents - a.totalCents);
  if (!rows.length) return `<div class="empty">${esc(summary.label)} 没有记录</div>`;
  return rows
    .map(
      (row) => `<button class="drill-row" type="button" data-url="/summary/drill?level=bills&mode=${summary.mode}&value=${summary.value}&scope=${scope}&uid=${row.id}">
      <span class="drill-name">${esc(row.name)}</span>
      <span class="muted">${row.count} 笔</span>
      <span class="num">${money(row.totalCents)} 元</span>
      <span class="chev">›</span></button>`
    )
    .join("");
}

function billRowsHtml(bills) {
  if (!bills.length) return `<div class="empty">没有记录</div>`;
  return `<table class="mini-table">
  <thead><tr><th>编号</th><th>月份</th><th>类别</th><th class="num">金额(元)</th><th>状态</th><th>备注</th></tr></thead>
  <tbody>${bills
    .map(
      (bill) => `<tr>
      <td><a href="/bills/${bill.id}">${esc(bill.bill_no)}</a></td>
      <td>${esc(bill.period)}</td>
      <td>${esc(bill.category)}</td>
      <td class="num">${money(bill.amount_cents)}</td>
      <td><span class="badge ${bill.status.toLowerCase()}">${STATUS_LABELS[bill.status]}</span></td>
      <td title="${esc(bill.remark || "")}">${bill.remark ? esc(bill.remark) : "—"}</td>
    </tr>`
    )
    .join("")}</tbody></table>`;
}

module.exports = {
  memberColorMap,
  memberStats,
  memberStatsHtml,
  memberShareHtml,
  summaryPage,
  memberRowsHtml,
  billRowsHtml,
};
