import { Badge } from "@/components/ui/badge";
import type { BillStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: BillStatus }) {
  return status === "CONFIRMED" ? (
    <Badge variant="success">已确认</Badge>
  ) : (
    <Badge variant="warning">待确认</Badge>
  );
}
