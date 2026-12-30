/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    // 构建时不因 lint 规则中断部署
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
