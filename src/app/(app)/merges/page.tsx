"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/client";
import { formatDateTime, formatMoney } from "@/lib/format";

type MergeItem = {
  id: number;
  mergeNo: string;
  period: string;
  totalCents: number;
  billCount: number;
  createdAt: string;
  createdBy: { id: number; username: string; displayName: string };
  bills: Array<{ id: number; billNo: string; category: string; amountCents: number }>;
};

type MergesResponse = {
  myMerges: MergeItem[];
  otherMerges: MergeItem[];
  myPendingCount: number;
  otherPendingCount: number;
  periods: string[];
  myTotalCents: number;
  otherTotalCents: number;
};

type MergeResponse = {
  message: string;
  created: Array<{ mergeNo: string; period: string; billCount: number }>;
  skipped: Array<{ period: string; billCount: number; reason: string }>;
};

function MergeTable({
  merges,
  readonly,
}: {
  merges: MergeItem[];
  readonly: boolean;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="table-th">合并单号</th>
              <th className="table-th">月份</th>
              <th className="table-th text-right">明细笔数</th>
              <th className="table-th text-right">合计金额</th>
              {readonly && <th className="table-th">创建人</th>}
              <th className="table-th">生成时间</th>
              <th className="table-th text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            {merges.length === 0 ? (
              <tr>
                <td colSpan={readonly ? 7 : 6} className="table-td py-10 text-center text-slate-400">
                  {readonly ? "暂无其他用户的合并单" : "暂无合并单，点击右上角「一键生成合并单」开始"}
                </td>
              </tr>
            ) : (
              merges.map((merge) => (
                <tr key={merge.id} className="hover:bg-slate-50/70">
                  <td className="table-td font-mono text-xs text-slate-600">
                    {merge.mergeNo}
                  </td>
                  <td className="table-td">{merge.period}</td>
                  <td className="table-td text-right">{merge.billCount} 笔</td>
                  <td className="table-td text-right font-semibold tabular-nums">
                    {formatMoney(merge.totalCents)}
                  </td>
                  {readonly && (
                    <td className="table-td text-xs text-slate-500">
                      {merge.createdBy.displayName}
                      <span className="ml-1 text-slate-400">@{merge.createdBy.username}</span>
                    </td>
                  )}
                  <td className="table-td text-xs text-slate-500">
                    {formatDateTime(merge.createdAt)}
                  </td>
                  <td className="table-td text-right">
                    <div className="flex justify-end gap-3">
                      <Link
                        href={`/merges/${merge.id}`}
                        className="text-xs font-medium text-brand-600 hover:underline"
                      >
                        查看详情
                      </Link>
                      <a
                        href={`/api/merges/${merge.id}/export`}
                        className="text-xs text-slate-500 hover:text-brand-600"
                      >
                        导出 CSV
                      </a>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MergesPage() {
  const [data, setData] = useState<MergesResponse | null>(null);
  const [tab, setTab] = useState<"mine" | "others">("mine");
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MergeResponse | null>(null);

  const loadMerges = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      if (period) params.set("period", period);
      setData(await apiFetch<MergesResponse>(`/api/merges?${params.toString()}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载合并单失败");
    }
  }, [period]);

  useEffect(() => {
    loadMerges();
  }, [loadMerges]);

  async function handleGenerate() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await apiFetch<MergeResponse>("/api/merges", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setResult(res);
      await loadMerges();
    } catch (err) {
      setError(err instanceof Error ? err.message : "生成合并单失败");
    } finally {
      setBusy(false);
    }
  }

  const isMine = tab === "mine";
  const merges = isMine ? data?.myMerges || [] : data?.otherMerges || [];
  const totalCents = isMine ? data?.myTotalCents ?? 0 : data?.otherTotalCents ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">月度合并单</h1>
          <p className="mt-1 text-sm text-slate-500">
            按月份汇总自己已提交的开销，每月生成一张月度合并单；他人的合并单可查看详情
          </p>
        </div>
        <button onClick={handleGenerate} disabled={busy} className="btn-primary">
          ⚡ 一键生成我的月度合并单
          {data && data.myPendingCount > 0 ? `（${data.myPendingCount} 条待合并）` : ""}
        </button>
      </div>

      <div className="rounded-lg border border-brand-100 bg-brand-50/60 px-4 py-3 text-sm text-brand-700">
        操作说明：先在
        <Link href="/bills" className="mx-1 font-medium underline">
          我的开销记录
        </Link>
        中提交草稿，再点击「一键生成我的月度合并单」。每人按月份独立合并，同一月份不会重复合并；他人的合并单仅供查看。
      </div>

      <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
        <button
          onClick={() => setTab("mine")}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
            isMine ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          我的合并单
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${isMine ? "bg-white/20" : "bg-slate-100"}`}>
            {data?.myMerges.length ?? 0}
          </span>
        </button>
        <button
          onClick={() => setTab("others")}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
            !isMine ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          他人合并单（只读）
          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${!isMine ? "bg-white/20" : "bg-slate-100"}`}>
            {data?.otherMerges.length ?? 0}
          </span>
        </button>
      </div>

      {result && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="font-medium">{result.message}</div>
          {result.created.length > 0 && (
            <ul className="mt-1.5 list-disc pl-5 text-xs">
              {result.created.map((item) => (
                <li key={item.mergeNo}>
                  {item.mergeNo} · {item.period}（{item.billCount} 笔）
                </li>
              ))}
            </ul>
          )}
          {result.skipped.length > 0 && (
            <ul className="mt-1.5 list-disc pl-5 text-xs text-amber-700">
              {result.skipped.map((item) => (
                <li key={item.period}>{item.period}：{item.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="card flex items-center gap-3 p-4">
        <label className="text-sm text-slate-600">按月份筛选</label>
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
        <span className="ml-auto text-xs text-slate-500">
          共 {merges.length} 张合并单，合计{" "}
          <strong className="text-sm text-slate-800">{formatMoney(totalCents)}</strong>
        </span>
      </div>

      {!data ? (
        <div className="card p-10 text-center text-sm text-slate-400">加载中...</div>
      ) : (
        <MergeTable merges={merges} readonly={!isMine} />
      )}
    </div>
  );
}
