import { Alert, AlertDescription } from "@/components/ui/alert";

export function FlashBanner({ message, type }: { message?: string; type?: string }) {
  if (!message) return null;
  const variant =
    type === "error" ? "destructive" : type === "warn" ? "warning" : "success";
  return (
    <Alert variant={variant} className="mb-4 animate-fade-in">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
