import type { Metadata, Viewport } from "next";
import "./globals.css";
import { DisableZoom } from "@/components/disable-zoom";

export const metadata: Metadata = {
  title: "孩子开销账本",
  description: "家庭两人用的孩子开销记账本：一方记录，对方确认。",
  manifest: "/manifest.webmanifest",
  applicationName: "开销账本",
  appleWebApp: {
    capable: true,
    title: "开销账本",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0b9e5a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <DisableZoom />
      </body>
    </html>
  );
}
