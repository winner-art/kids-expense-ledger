"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch } from "@/lib/client";
import { formatDateTime, formatMoney } from "@/lib/format";

type BillDetail = {
  id: number;
  billNo: string;
  period: string;
  category: string;
  amountCents: number;
  remark: string | null;
  status: string;
  createdAt: string;
  submittedAt: string | null;
  createdBy: { id: number; username: string; displayName: string };
  mergeId: number | null;
  merge: {
    id: number;
    mergeNo: string;
    period: string;
    totalCents: number;
  } | null;
};

export default function BillDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [bill, setBill] = useState<BillDetail | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!params?.id) return;
    apiFetch<{ bill: BillDetail; isOwner: boolean }>(`/api/bills/${params.id}`)
      .then((res) => {
        setBill(res.bill);
        setIsOwner(res.isOwner);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "加载开销记录详情失败"));
  }, [params?.id]);

  async function handleSubmit() {
    if (!bill) return;
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch<{ message: string }>(`/api/bills/${bill.id}/submit`, {
        method: "PATCH",
      });
      setNotice(res.message);
      const refreshed = await apiFetch<{ bill: BillDetail; isOwner: boolean }>(
        `/api/bills/${bill.id}`
      );
      setBill(refreshed.bill);
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!bill) return;
    if (!window.confirm(`确认删除草稿开销记录 ${bill.billNo} 吗？`)) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/api/bills/${bill.id}`, { method: "DELETE" });
      router.push("/bills");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
      setBusy(false);
    }
  }

  if (error && !bill) {
    return (
      <div className="space-y-4">
        <Link href="/bills" className="text-xs text-slate-500 hover:text-brand-600">
          ← 返回开销记录列表
        </Link>
        <div className="card p-6 text-sm text-rose-700">{error}</div>
      </div>
    );
  }

  if (!bill) {
    return <div className="card p-10 text-center text-sm text-slate-400">加载中...</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={isOwner ? "/bills" : "/bills?tab=others"}
            className="text-xs text-slate-500 hover:text-brand-600"
          >
            ← 返回开销记录列表
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            开销记录详情 · {bill.billNo}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            月份 {bill.period} ／ 开销类别：{bill.category}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isOwner && bill.status === "DRAFT" && (
            <>
              <button onClick={handleSubmit} disabled={busy} className="btn-primary">
                提交开销记录
              </button>
              <button onClick={handleDelete} disabled={busy} className="btn-danger">
                删除草稿
              </button>
            </>
          )}
          {bill.status === "MERGED" && bill.mergeId && (
            <Link href={`/merges/${bill.mergeId}`} className="btn-secondary">
              查看合并单 {bill.merge?.mergeNo} →
            </Link>
          )}
        </div>
      </div>

      {!isOwner && (
        <div className="rounded-lg border border-slate-200 bg-slate-100/80 px-4 py-3 text-sm text-slate-600">
          🔒 这是 <strong>{bill.createdBy.displayName}</strong>（@{bill.createdBy.username}）创建的开销记录，你只有查看权限，不能对其提交、删除或合并。
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="card p-6">
        <h2 className="text-sm font-semibold text-slate-900">基本信息</h2>
        <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          {[
            { label: "开销记录编号", value: bill.billNo },
            { label: "月份", value: bill.period },
            { label: "开销类别", value: bill.category },
            { label: "金额", value: formatMoney(bill.amountCents), highlight: true },
            { label: "状态", value: <StatusBadge status={bill.status} /> },
            {
              label: "创建人",
              value: `${bill.createdBy.displayName}（@${bill.createdBy.username}）${isOwner ? " · 我" : ""}`,
            },
            { label: "创建时间", value: formatDateTime(bill.createdAt) },
            { label: "提交时间", value: formatDateTime(bill.submittedAt) },
            {
              label: "所属合并单",
              value: bill.merge ? (
                <Link
                  href={`/merges/${bill.merge.id}`}
                  className="font-medium text-brand-600 hover:underline"
                >
                  {bill.merge.mergeNo}（合计 {formatMoney(bill.merge.totalCents)}）
                </Link>
              ) : (
                "-"
              ),
            },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-xs text-slate-500">{item.label}</dt>
              <dd
                className={`mt-1 text-sm ${
                  item.highlight
                    ? "text-lg font-bold text-brand-600 tabular-nums"
                    : "font-medium text-slate-800"
                }`}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 border-t border-slate-100 pt-5">
          <div className="text-xs text-slate-500">备注</div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
            {bill.remark || "无"}
          </p>
        </div>
      </div>
    </div>
  );
}
