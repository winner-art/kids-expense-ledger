import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "孩子开销账本",
    short_name: "开销账本",
    description: "家庭两人用的孩子开销记账本：一方记录，对方确认。",
    start_url: "/bills",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "zh-CN",
    background_color: "#f6f7f9",
    theme_color: "#0b9e5a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
