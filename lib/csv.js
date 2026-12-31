/** CSV 导出 */
const { STATUS_LABELS } = require("./config");
const { csvLine, money, shortTime } = require("./util");
function categoryCsv(summary) {
  const lines = [csvLine(["统计范围", "开销类别", "记录数", "金额(元)", "占总开销(%)"])];
  for (const row of summary.byCategory) {
    const share = summary.totalCents ? (row.totalCents / summary.totalCents) * 100 : 0;
    lines.push(csvLine([summary.label, row.category, row.billCount, money(row.totalCents), share.toFixed(1)]));
  }
  lines.push(csvLine([summary.label, "合计", summary.totalBills, money(summary.totalCents), "100.0"]));
  return lines.join("\r\n");
}

function monthlyDetailCsv(bills) {
  const lines = [
    csvLine(["月份", "记录编号", "开销类别", "金额(元)", "状态", "记录人", "确认人", "备注", "记录时间"]),
  ];
  for (const bill of bills) {
    lines.push(
      csvLine([
        bill.period,
        bill.bill_no,
        bill.category,
        money(bill.amount_cents),
        STATUS_LABELS[bill.status] || bill.status,
        bill.creator_name || "",
        bill.confirmer_name || "",
        bill.remark || "",
        shortTime(bill.submitted_at),
      ])
    );
  }
  const total = bills.reduce((sum, bill) => sum + bill.amount_cents, 0);
  lines.push(csvLine(["合计", `共 ${bills.length} 笔`, "", money(total), "", "", "", "", ""]));
  return lines.join("\r\n");
}

module.exports = { categoryCsv, monthlyDetailCsv };
