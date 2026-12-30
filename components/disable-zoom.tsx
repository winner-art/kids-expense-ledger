"use client";

import { useEffect } from "react";

// iOS 上禁用捏合缩放，保持 App 手感
export function DisableZoom() {
  useEffect(() => {
    const handler = (event: Event) => event.preventDefault();
    document.addEventListener("gesturestart", handler);
    return () => document.removeEventListener("gesturestart", handler);
  }, []);
  return null;
}
