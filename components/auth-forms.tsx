"use client";

import { useFormState } from "react-dom";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/submit-button";
import { changePasswordAction, loginAction, registerAction } from "@/app/actions/auth";

function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export function LoginForm() {
  const [state, formAction] = useFormState(loginAction, { error: null });
  return (
    <form action={formAction} className="space-y-4">
      <ErrorAlert message={state.error} />
      <div className="space-y-2">
        <Label htmlFor="username">用户名</Label>
        <Input id="username" name="username" autoComplete="username" required autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">密码</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <SubmitButton className="w-full">登录</SubmitButton>
    </form>
  );
}

export function RegisterForm() {
  const [state, formAction] = useFormState(registerAction, { error: null });
  return (
    <form action={formAction} className="space-y-4">
      <ErrorAlert message={state.error} />
      <div className="space-y-2">
        <Label htmlFor="username">用户名</Label>
        <Input id="username" name="username" autoComplete="username" minLength={3} maxLength={20} required autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="display_name">显示名称</Label>
        <Input id="display_name" name="display_name" maxLength={20} placeholder="例如：林妈妈" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">密码</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={6} required />
      </div>
      <SubmitButton className="w-full">注册并登录</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, formAction] = useFormState(changePasswordAction, { error: null });
  return (
    <form action={formAction} className="space-y-5">
      <ErrorAlert message={state.error} />
      <div className="space-y-2">
        <Label htmlFor="current">当前密码</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="next">新密码</Label>
        <Input id="next" name="next" type="password" autoComplete="new-password" minLength={6} placeholder="至少 6 位" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">确认新密码</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={6} required />
      </div>
      <div className="flex justify-end">
        <SubmitButton className="w-full sm:w-auto">保存新密码</SubmitButton>
      </div>
    </form>
  );
}
