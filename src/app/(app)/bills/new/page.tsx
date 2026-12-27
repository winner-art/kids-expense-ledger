"use client";

import Link from "next/link";
import { useState } from "react";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { apiFetch } from "@/lib/client";

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function NewBillPage() {
  const [period, setPeriod] = useState(currentMonth());
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ billNo: string; submitNow: boolean } | null>(null);

  async function handleSave(submitNow: boolean) {
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ bill: { billNo: string } }>("/api/bills", {
        method: "POST",
        body: JSON.stringify({
          period,
          category,
          amount,
          remark,
          submitNow,
        }),
      });
      setCreated({ billNo: res.bill.billNo, submitNow });
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存开销记录失败");
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="mx-auto max-w-lg">
        <div className="card p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-600">
            ✓
          </div>
          <h1 className="text-xl font-bold text-slate-900">已记下这笔开销</h1>
          <p className="mt-2 text-sm text-slate-600">
            记录编号 <span className="font-mono font-semibold">{created.billNo}</span>，
            当前状态为「{created.submitNow ? "已提交" : "草稿"}」。
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/bills" className="btn-primary">
              返回开销记录
            </Link>
            <button
              onClick={() => {
                setCreated(null);
                setAmount("");
                setRemark("");
              }}
              className="btn-secondary"
            >
              继续记一笔
            </button>
          </div>
          {created.submitNow && (
            <div className="mt-5 text-xs text-slate-500">
              月度结束后可在「月度合并单」按月份汇总 →{" "}
              <Link href="/merges" className="text-brand-600 underline">
                前往月度合并单
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/bills" className="text-xs text-slate-500 hover:text-brand-600">
          ← 返回开销记录
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">记一笔</h1>
        <p className="mt-1 text-sm text-slate-500">
          填写月份、开销类别与金额，记录日常育儿花费
        </p>
      </div>

      <form
        className="card space-y-5 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(false);
        }}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="period">
              月份 <span className="text-rose-500">*</span>
            </label>
            <input
              id="period"
              type="month"
              className="input"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              required
            />
            <p className="mt-1 text-xs text-slate-400">格式 YYYY-MM，如 2026-12</p>
          </div>
          <div>
            <label className="label" htmlFor="category">
              开销类别 <span className="text-rose-500">*</span>
            </label>
            <select
              id="category"
              className="input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
            >
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="amount">
            金额（元） <span className="text-rose-500">*</span>
          </label>
          <input
            id="amount"
            type="number"
            step="0.01"
            min="0.01"
            className="input"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="remark">
            备注
          </label>
          <textarea
            id="remark"
            className="input min-h-[90px] resize-y"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            placeholder="选填，例如：幼儿园午餐、钢琴课、买绘本等"
            maxLength={500}
          />
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-5">
          <button type="submit" disabled={busy} className="btn-secondary">
            保存为草稿
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave(true)}
            className="btn-primary"
          >
            ⚡ 保存并一键提交
          </button>
        </div>
      </form>
    </div>
  );
}
