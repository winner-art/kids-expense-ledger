import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "孩子开销账本",
  description: "简单便捷的家庭日常孩子开销记录、月度合并与统计汇总",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body className="font-sans">{children}</body>
    </html>
  );
}
