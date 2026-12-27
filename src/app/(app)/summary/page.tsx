"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/client";
import { formatMoney } from "@/lib/format";

type MonthlySummary = {
  month: string;
  availableMonths: string[];
  totalBills: number;
  totalCents: number;
  statusBreakdown: Record<
    "DRAFT" | "SUBMITTED" | "MERGED",
    { count: number; totalCents: number }
  >;
  mergeCount: number;
  mergeTotalCents: number;
  byCategory: Array<{
    category: string;
    billCount: number;
    totalCents: number;
  }>;
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function SummaryPage() {
  const [month, setMonth] = useState(currentMonth());
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (targetMonth: string, targetScope: "mine" | "all") => {
    setError("");
    try {
      const res = await apiFetch<{ summary: MonthlySummary }>(
        `/api/summary?month=${encodeURIComponent(targetMonth)}&scope=${targetScope}`
      );
      setSummary(res.summary);
      if (
        res.summary.availableMonths.length > 0 &&
        !res.summary.availableMonths.includes(targetMonth)
      ) {
        setMonth(res.summary.availableMonths[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载月度汇总失败");
    }
  }, []);

  useEffect(() => {
    load(month, scope);
  }, [load, month, scope]);

  const exportUrl = (group: "category" | "detail") =>
    `/api/summary/export?month=${encodeURIComponent(month)}&scope=${scope}&group=${group}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">月度汇总</h1>
          <p className="mt-1 text-sm text-slate-500">
            按月份统计孩子开销笔数、总金额与开销类别分布，支持导出 CSV
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className="input w-auto"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          {summary && summary.availableMonths.length > 0 && (
            <select
              className="input w-auto"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            >
              {summary.availableMonths.map((m) => (
                <option key={m} value={m}>
                  已有数据：{m}
                </option>
              ))}
            </select>
          )}
          <a href={exportUrl("detail")} className="btn-secondary">
            ↓ 导出当月明细 CSV
          </a>
          <a href={exportUrl("category")} className="btn-primary">
            ↓ 按类别汇总 CSV
          </a>
        </div>
      </div>

      <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        <button
          onClick={() => setScope("mine")}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            scope === "mine" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          我的开销汇总
        </button>
        <button
          onClick={() => setScope("all")}
          className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
            scope === "all" ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          全部家庭成员汇总（只读）
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {!summary ? (
        <div className="card p-10 text-center text-sm text-slate-400">加载中...</div>
      ) : (
        <>
          <div className="text-xs text-slate-500">
            当前范围：{scope === "mine" ? "仅我记录的开销与合并单" : "全部家庭成员的开销与合并单（仅统计查看）"}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card p-5">
              <div className="text-xs text-slate-500">{summary.month} 开销笔数</div>
              <div className="mt-1 text-3xl font-bold text-slate-900">
                {summary.totalBills}
              </div>
              <div className="mt-1 text-xs text-slate-400">含草稿、已提交与已合并</div>
            </div>
            <div className="card p-5">
              <div className="text-xs text-slate-500">{summary.month} 总金额</div>
              <div className="mt-1 text-3xl font-bold text-brand-600 tabular-nums">
                {formatMoney(summary.totalCents)}
              </div>
              <div className="mt-1 text-xs text-slate-400">所有开销记录金额合计</div>
            </div>
            <div className="card p-5">
              <div className="text-xs text-slate-500">月度合并单</div>
              <div className="mt-1 text-3xl font-bold text-emerald-600">
                {summary.mergeCount}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                合并金额 {formatMoney(summary.mergeTotalCents)}
              </div>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">按状态分布</h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { label: "草稿", key: "DRAFT" as const, note: "待提交" },
                { label: "已提交", key: "SUBMITTED" as const, note: "待合并" },
                { label: "已合并", key: "MERGED" as const, note: "已生成月度合并单" },
              ].map((item) => {
                const stat = summary.statusBreakdown[item.key];
                return (
                  <div key={item.key} className="rounded-lg bg-slate-50 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-600">{item.label}</span>
                      <span className="text-xs text-slate-400">{item.note}</span>
                    </div>
                    <div className="mt-2 text-lg font-bold text-slate-900">
                      {formatMoney(stat.totalCents)}
                    </div>
                    <div className="text-xs text-slate-500">{stat.count} 笔</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">
                按开销类别分布（{summary.month}）
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">开销类别</th>
                    <th className="table-th text-right">记录数</th>
                    <th className="table-th text-right">金额</th>
                    <th className="table-th text-right">占比</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.byCategory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="table-td py-10 text-center text-slate-400">
                        暂无类别数据
                      </td>
                    </tr>
                  ) : (
                    summary.byCategory.map((row) => {
                      const pct =
                        summary.totalCents > 0
                          ? (row.totalCents / summary.totalCents) * 100
                          : 0;
                      return (
                        <tr key={row.category} className="hover:bg-slate-50/70">
                          <td className="table-td font-medium text-slate-900">
                            {row.category}
                          </td>
                          <td className="table-td text-right">{row.billCount}</td>
                          <td className="table-td text-right font-semibold tabular-nums">
                            {formatMoney(row.totalCents)}
                          </td>
                          <td className="table-td text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-brand-500"
                                  style={{ width: `${pct.toFixed(1)}%` }}
                                />
                              </div>
                              <span className="w-12 text-right text-xs tabular-nums text-slate-500">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {summary.byCategory.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold text-slate-900">
                      <td className="table-td">合计</td>
                      <td className="table-td text-right">{summary.totalBills}</td>
                      <td className="table-td text-right text-brand-600 tabular-nums">
                        {formatMoney(summary.totalCents)}
                      </td>
                      <td className="table-td text-right text-xs text-slate-500">100.0%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
