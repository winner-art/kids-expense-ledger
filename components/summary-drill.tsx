"use client";

import { useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { money } from "@/lib/money";
import type { BillStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DrillBill = {
  id: number;
  bill_no: string;
  period: string;
  category: string;
  amount_cents: number;
  status: BillStatus;
  remark: string | null;
};

// 顶层节点只带汇总信息与懒加载地址，展开时才去取明细
export type DrillNode = {
  key: string;
  label: string;
  count: number;
  totalCents: number;
  url?: string;
};

type Loaded =
  | { kind: "members"; nodes: DrillNode[] }
  | { kind: "bills"; bills: DrillBill[] };

function BillsPanel({ bills }: { bills: DrillBill[] }) {
  if (!bills.length) {
    return <p className="px-2 py-3 text-xs text-muted-foreground">没有记录</p>;
  }
  return (
    <div className="overflow-x-auto px-1 py-2">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground">
            <th className="px-2 py-1.5 text-left font-medium">编号</th>
            <th className="hidden px-2 py-1.5 text-left font-medium sm:table-cell">月份</th>
            <th className="px-2 py-1.5 text-left font-medium">类别</th>
            <th className="px-2 py-1.5 text-right font-medium">金额(元)</th>
            <th className="px-2 py-1.5 text-left font-medium">状态</th>
            <th className="hidden px-2 py-1.5 text-left font-medium sm:table-cell">备注</th>
          </tr>
        </thead>
        <tbody>
          {bills.map((bill) => (
            <tr key={bill.id} className="border-t">
              <td className="px-2 py-1.5 font-semibold text-primary">{bill.bill_no}</td>
              <td className="hidden px-2 py-1.5 text-muted-foreground sm:table-cell">
                {bill.period}
              </td>
              <td className="px-2 py-1.5">{bill.category}</td>
              <td className="tabular px-2 py-1.5 text-right">{money(bill.amount_cents)}</td>
              <td className="px-2 py-1.5">
                <StatusBadge status={bill.status} />
              </td>
              <td className="hidden max-w-[12rem] truncate px-2 py-1.5 text-muted-foreground sm:table-cell">
                {bill.remark || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type RowProps = {
  node: DrillNode;
  depth: number;
  expanded: Set<string>;
  data: Record<string, Loaded>;
  loading: Record<string, boolean>;
  failed: Record<string, boolean>;
  onToggle: (node: DrillNode) => void;
};

function NodeRow({ node, depth, expanded, data, loading, failed, onToggle }: RowProps) {
  const open = expanded.has(node.key);
  const loaded = data[node.key];
  const busy = loading[node.key];
  const isError = failed[node.key];
  const expandable = Boolean(node.url);

  return (
    <div className={depth === 0 ? "border-b last:border-b-0" : "border-t first:border-t-0"}>
      <button
        type="button"
        onClick={() => onToggle(node)}
        disabled={!expandable}
        className={cn(
          "flex w-full items-center gap-2 text-left transition-colors",
          expandable && "hover:bg-muted/50",
          depth === 0 ? "px-4 py-3" : "px-2 py-2",
        )}
      >
        <ChevronRight
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90",
            !expandable && "opacity-0",
          )}
        />
        <span className={cn("flex-1 truncate", depth === 0 ? "font-medium" : "text-sm")}>
          {node.label}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{node.count} 笔</span>
        <span className="tabular w-20 shrink-0 text-right text-sm font-semibold sm:w-24">
          {money(node.totalCents)} 元
        </span>
      </button>

      {open && expandable ? (
        <div className={cn("bg-muted/20", depth === 0 ? "px-2 pb-2 sm:px-5" : "px-1 pb-1")}>
          {busy && !loaded ? (
            <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              加载中…
            </div>
          ) : null}

          {isError ? <p className="px-2 py-3 text-xs text-destructive">加载失败，请重试</p> : null}

          {loaded?.kind === "members"
            ? loaded.nodes.length
              ? loaded.nodes.map((child) => (
                  <NodeRow
                    key={child.key}
                    node={child}
                    depth={depth + 1}
                    expanded={expanded}
                    data={data}
                    loading={loading}
                    failed={failed}
                    onToggle={onToggle}
                  />
                ))
              : <p className="px-2 py-3 text-xs text-muted-foreground">没有记录</p>
            : null}

          {loaded?.kind === "bills" ? <BillsPanel bills={loaded.bills} /> : null}
        </div>
      ) : null}
    </div>
  );
}

export function SummaryDrill({ nodes, emptyText }: { nodes: DrillNode[]; emptyText: string }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set<string>());
  const [data, setData] = useState<Record<string, Loaded>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  async function onToggle(node: DrillNode) {
    if (!node.url) return;

    if (expanded.has(node.key)) {
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(node.key);
        return next;
      });
      return;
    }

    setExpanded((prev) => new Set(prev).add(node.key));
    if (data[node.key] || loading[node.key]) return;

    setLoading((prev) => ({ ...prev, [node.key]: true }));
    setFailed((prev) => ({ ...prev, [node.key]: false }));
    try {
      const res = await fetch(node.url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`http ${res.status}`);
      const json = (await res.json()) as Loaded;
      setData((prev) => ({ ...prev, [node.key]: json }));
    } catch {
      setFailed((prev) => ({ ...prev, [node.key]: true }));
    } finally {
      setLoading((prev) => ({ ...prev, [node.key]: false }));
    }
  }

  if (!nodes.length) {
    return <div className="px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</div>;
  }

  return (
    <div>
      {nodes.map((node) => (
        <NodeRow
          key={node.key}
          node={node}
          depth={0}
          expanded={expanded}
          data={data}
          loading={loading}
          failed={failed}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}
