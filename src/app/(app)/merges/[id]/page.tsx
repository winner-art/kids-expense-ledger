"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch } from "@/lib/client";
import { formatDateTime, formatMoney } from "@/lib/format";

type MergeDetail = {
  id: number;
  mergeNo: string;
  period: string;
  totalCents: number;
  billCount: number;
  createdAt: string;
  createdBy: { displayName: string; username: string };
  bills: Array<{
    id: number;
    billNo: string;
    category: string;
    amountCents: number;
    remark: string | null;
    status: string;
    submittedAt: string | null;
  }>;
};

export default function MergeDetailPage() {
  const params = useParams<{ id: string }>();
  const [merge, setMerge] = useState<MergeDetail | null>(null);
  const [isOwner, setIsOwner] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.id) return;
    apiFetch<{ merge: MergeDetail; isOwner: boolean }>(`/api/merges/${params.id}`)
      .then((res) => {
        setMerge(res.merge);
        setIsOwner(res.isOwner);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "加载合并单失败"));
  }, [params?.id]);

  if (error) {
    return (
      <div className="space-y-4">
        <Link href="/merges" className="text-xs text-slate-500 hover:text-brand-600">
          ← 返回合并单列表
        </Link>
        <div className="card p-6 text-sm text-rose-700">{error}</div>
      </div>
    );
  }

  if (!merge) {
    return <div className="card p-10 text-center text-sm text-slate-400">加载中...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/merges" className="text-xs text-slate-500 hover:text-brand-600">
            ← 返回合并单列表
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            合并单详情 · {merge.mergeNo}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {merge.period} 月度汇总 · 共 {merge.billCount} 笔开销
          </p>
        </div>
        <a href={`/api/merges/${merge.id}/export`} className="btn-secondary">
          ↓ 导出明细 CSV
        </a>
      </div>

      {!isOwner && (
        <div className="rounded-lg border border-slate-200 bg-slate-100/80 px-4 py-3 text-sm text-slate-600">
          🔒 这是 <strong>{merge.createdBy.displayName}</strong> 生成的合并单，你当前为只读查看，可查看明细或导出 CSV。
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs text-slate-500">月份</div>
          <div className="mt-1 text-lg font-bold text-slate-900">{merge.period}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">明细笔数</div>
          <div className="mt-1 text-lg font-bold text-slate-900">{merge.billCount} 笔</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">合计金额</div>
          <div className="mt-1 text-lg font-bold text-brand-600 tabular-nums">
            {formatMoney(merge.totalCents)}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">生成时间 / 操作人</div>
          <div className="mt-1 text-sm font-medium text-slate-800">
            {formatDateTime(merge.createdAt)}
          </div>
          <div className="text-xs text-slate-400">{merge.createdBy.displayName}</div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">开销明细</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">记录编号</th>
                <th className="table-th">开销类别</th>
                <th className="table-th text-right">金额</th>
                <th className="table-th">状态</th>
                <th className="table-th">备注</th>
                <th className="table-th">提交时间</th>
              </tr>
            </thead>
            <tbody>
              {merge.bills.map((bill) => (
                <tr key={bill.id} className="hover:bg-slate-50/70">
                  <td className="table-td font-mono text-xs text-slate-600">
                    {bill.billNo}
                  </td>
                  <td className="table-td">{bill.category}</td>
                  <td className="table-td text-right font-semibold tabular-nums">
                    {formatMoney(bill.amountCents)}
                  </td>
                  <td className="table-td">
                    <StatusBadge status={bill.status} />
                  </td>
                  <td className="table-td max-w-[240px] truncate text-slate-500" title={bill.remark || ""}>
                    {bill.remark || "-"}
                  </td>
                  <td className="table-td text-xs text-slate-500">
                    {formatDateTime(bill.submittedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td className="table-td" colSpan={2}>
                  合计（共 {merge.billCount} 笔）
                </td>
                <td className="table-td text-right text-brand-600 tabular-nums">
                  {formatMoney(merge.totalCents)}
                </td>
                <td className="table-td" colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
