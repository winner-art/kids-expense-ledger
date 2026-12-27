"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch } from "@/lib/client";
import { formatDateTime, formatMoney } from "@/lib/format";

type BillItem = {
  id: number;
  billNo: string;
  period: string;
  category: string;
  amountCents: number;
  remark: string | null;
  status: string;
  submittedAt: string | null;
  createdAt: string;
  mergeId: number | null;
  createdBy: { id: number; username: string; displayName: string };
  merge: { mergeNo: string } | null;
};

type Stats = {
  totalCount: number;
  totalCents: number;
  draftCount: number;
  submittedCount: number;
  mergedCount: number;
};

type BillsResponse = {
  myBills: BillItem[];
  otherBills: BillItem[];
  myStats: Stats;
  otherStats: Stats;
  periods: string[];
};

function StatsCards({
  stats,
  label,
  status,
  onSelect,
}: {
  stats: Stats;
  label: string;
  status: string;
  onSelect: (status: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        { label: `${label}总数`, value: stats.totalCount, sub: formatMoney(stats.totalCents), color: "text-slate-900", filter: "" },
        { label: "草稿", value: stats.draftCount, sub: "待提交", color: "text-slate-600", filter: "DRAFT" },
        { label: "已提交", value: stats.submittedCount, sub: "待合并", color: "text-amber-600", filter: "SUBMITTED" },
        { label: "已合并", value: stats.mergedCount, sub: "已生成合并单", color: "text-emerald-600", filter: "MERGED" },
      ].map((item) => {
        const active = status === item.filter;
        return (
          <button
            key={item.label}
            type="button"
            onClick={() => onSelect(active ? "" : item.filter)}
            title={active ? "再次点击取消筛选" : `点击筛选${item.label === `${label}总数` ? "全部状态" : item.label}`}
            className={`card p-4 text-left transition-all hover:border-brand-300 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-400 ${
              active ? "border-brand-400 bg-brand-50/60 ring-1 ring-brand-300" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-slate-500">{item.label}</div>
              {active && (
                <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  筛选中
                </span>
              )}
            </div>
            <div className={`mt-1 text-2xl font-bold ${item.color}`}>{item.value}</div>
            <div className="mt-0.5 text-xs text-slate-400">{item.sub}</div>
          </button>
        );
      })}
    </div>
  );
}

function BillTable({
  bills,
  readonly,
  busy,
  onSubmitOne,
  onDelete,
}: {
  bills: BillItem[];
  readonly: boolean;
  busy: boolean;
  onSubmitOne: (id: number) => void;
  onDelete: (id: number, billNo: string) => void;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
                <th className="table-th">记录编号</th>
              <th className="table-th">月份</th>
              <th className="table-th">开销类别</th>
              <th className="table-th text-right">金额</th>
              <th className="table-th">状态</th>
              <th className="table-th">备注</th>
              <th className="table-th">提交时间</th>
              {readonly && <th className="table-th">创建人</th>}
              <th className="table-th text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {bills.length === 0 ? (
              <tr>
                <td colSpan={readonly ? 9 : 8} className="table-td py-10 text-center text-slate-400">
                  {readonly ? "暂无其他用户的开销记录" : "暂无符合条件的开销记录"}
                </td>
              </tr>
            ) : (
              bills.map((bill) => (
                <tr key={bill.id} className="hover:bg-slate-50/70">
                  <td className="table-td font-mono text-xs text-slate-500">
                    {bill.billNo}
                  </td>
                  <td className="table-td">{bill.period}</td>
                  <td className="table-td">{bill.category}</td>
                  <td className="table-td text-right font-semibold tabular-nums">
                    {formatMoney(bill.amountCents)}
                  </td>
                  <td className="table-td">
                    <StatusBadge status={bill.status} />
                  </td>
                  <td className="table-td max-w-[180px] truncate text-slate-500" title={bill.remark || ""}>
                    {bill.remark || "-"}
                  </td>
                  <td className="table-td text-xs text-slate-500">
                    {formatDateTime(bill.submittedAt)}
                  </td>
                  {readonly && (
                    <td className="table-td text-xs text-slate-500">
                      {bill.createdBy.displayName}
                      <span className="ml-1 text-slate-400">@{bill.createdBy.username}</span>
                    </td>
                  )}
                  <td className="table-td text-right">
                    <div className="flex items-center justify-end gap-2.5">
                      {!readonly && bill.status === "DRAFT" && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => onSubmitOne(bill.id)}
                            className="text-xs font-medium text-brand-600 hover:text-brand-700"
                          >
                            提交
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => onDelete(bill.id, bill.billNo)}
                            className="text-xs text-slate-400 hover:text-rose-600"
                          >
                            删除
                          </button>
                        </>
                      )}
                      {!readonly && bill.status === "SUBMITTED" && (
                        <Link
                          href="/merges"
                          className="text-xs font-medium text-amber-600 hover:underline"
                        >
                          去合并
                        </Link>
                      )}
                      {bill.status === "MERGED" && bill.mergeId && (
                        <Link
                          href={`/merges/${bill.mergeId}`}
                          className="text-xs font-medium text-emerald-600 hover:underline"
                        >
                          {bill.merge?.mergeNo}
                        </Link>
                      )}
                      <Link
                        href={`/bills/${bill.id}`}
                        className="text-xs font-medium text-slate-600 hover:text-brand-600 hover:underline"
                      >
                        查看详情
                      </Link>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
        <span>共 {bills.length} 条开销记录</span>
        <span>
          当前列表合计：
          <strong className="ml-1 text-sm text-slate-800 tabular-nums">
            {formatMoney(bills.reduce((s, b) => s + b.amountCents, 0))}
          </strong>
        </span>
      </div>
    </div>
  );
}

export default function BillsPage() {
  const [data, setData] = useState<BillsResponse | null>(null);
  const [tab, setTab] = useState<"mine" | "others">("mine");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("");
  const [keyword, setKeyword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadBills = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (period) params.set("period", period);
      if (keyword.trim()) params.set("keyword", keyword.trim());
      setData(await apiFetch<BillsResponse>(`/api/bills?${params.toString()}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载开销记录失败");
    }
  }, [status, period, keyword]);

  useEffect(() => {
    loadBills();
  }, [loadBills]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("tab") === "others"
    ) {
      setTab("others");
    }
  }, []);

  async function handleSubmitOne(id: number) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch<{ message: string }>(`/api/bills/${id}/submit`, {
        method: "PATCH",
      });
      setNotice(res.message);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitAll() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch<{ message: string }>("/api/bills/submit-all", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setNotice(res.message);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "一键提交失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: number, billNo: string) {
    if (!window.confirm(`确认删除草稿开销记录 ${billNo} 吗？`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch<{ message: string }>(`/api/bills/${id}`, {
        method: "DELETE",
      });
      setNotice(res.message);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    } finally {
      setBusy(false);
    }
  }

  const isMine = tab === "mine";
  const bills = isMine ? data?.myBills || [] : data?.otherBills || [];
  const stats = isMine ? data?.myStats : data?.otherStats;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">开销记录</h1>
          <p className="mt-1 text-sm text-slate-500">
            记录孩子的日常花费；自己的记录可提交、删除与合并，他人的记录仅可查看详情
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleSubmitAll}
            disabled={busy}
            className="btn-secondary"
            title="只提交自己创建的草稿开销记录"
          >
            ⚡ 一键提交我的草稿
          </button>
          <Link href="/bills/new" className="btn-primary">
            ＋ 记一笔
          </Link>
        </div>
      </div>

      {/* 我的 / 他人分区标签 */}
      <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        <button
          onClick={() => setTab("mine")}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
            isMine ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          我的开销（可操作）
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${isMine ? "bg-white/20" : "bg-slate-100"}`}>
            {data?.myBills.length ?? 0}
          </span>
        </button>
        <button
          onClick={() => setTab("others")}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
            !isMine ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          他人开销（只读）
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${!isMine ? "bg-white/20" : "bg-slate-100"}`}>
            {data?.otherBills.length ?? 0}
          </span>
        </button>
      </div>

      {!isMine && (
        <div className="rounded-lg border border-slate-200 bg-slate-100/70 px-4 py-2.5 text-xs text-slate-600">
          当前为只读视图：可点击「查看详情」查看其他用户开销记录与合并单的完整信息，但无法提交、删除或合并这些开销记录。
        </div>
      )}

      {stats && (
        <StatsCards
          stats={stats}
          label={isMine ? "我的" : "他人"}
          status={status}
          onSelect={setStatus}
        />
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
          {notice.includes("已自动提交") && (
            <Link href="/merges" className="ml-2 font-medium underline">
              前往合并单页面生成合并单 →
            </Link>
          )}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* 筛选栏 */}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <select
          className="input w-auto min-w-[130px]"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">全部状态</option>
          <option value="DRAFT">草稿</option>
          <option value="SUBMITTED">已提交</option>
          <option value="MERGED">已合并</option>
        </select>
        <select
          className="input w-auto min-w-[140px]"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option value="">全部月份</option>
          {(data?.periods || []).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <input
          className="input min-w-[200px] flex-1"
          placeholder="搜索记录编号、开销类别或备注"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        {(status || period || keyword) && (
          <button
            className="text-xs text-slate-500 hover:text-brand-600"
            onClick={() => {
              setStatus("");
              setPeriod("");
              setKeyword("");
            }}
          >
            清空筛选
          </button>
        )}
      </div>

      {!data ? (
        <div className="card p-10 text-center text-sm text-slate-400">加载中...</div>
      ) : (
        <BillTable
          bills={bills}
          readonly={!isMine}
          busy={busy}
          onSubmitOne={handleSubmitOne}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
