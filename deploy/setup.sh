#!/usr/bin/env bash
# 在 Ubuntu 22.04/24.04 云服务器上一键部署「孩子开销账本」并绑定自有域名
# 用法：sudo bash deploy/setup.sh kidsledger.com you@example.com
set -euo pipefail

DOMAIN="${1:?用法: bash deploy/setup.sh <你的域名> <证书通知邮箱>}"
EMAIL="${2:?用法: bash deploy/setup.sh <你的域名> <证书通知邮箱>}"
APP_DIR="${3:-/opt/kids-ledger}"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> 检查域名解析（请确保 $DOMAIN 已 A 记录指向本机公网 IP）"
echo "    本机公网 IP: $(curl -fsS https://api.ipify.org 2>/dev/null || echo '获取失败')"
echo "    域名解析 IP: $(getent hosts "$DOMAIN" | awk '{print $1}' | head -1 || echo '暂无解析')"

echo "==> 安装 Docker / Nginx / Certbot"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl nginx certbot python3-certbot-nginx
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

echo "==> 复制应用文件到 $APP_DIR"
mkdir -p "$APP_DIR/data"
for item in Dockerfile docker-compose.yml package.json package-lock.json \
            next.config.ts tsconfig.json postcss.config.mjs tailwind.config.ts \
            prisma public scripts src deploy; do
  cp -a "$SOURCE_DIR/$item" "$APP_DIR/"
done

if [ ! -f "$APP_DIR/.env" ]; then
  if [ -z "${DATABASE_URL:-}" ]; then
    read -r -p "请输入 Supabase PostgreSQL 连接串: " DATABASE_URL
  fi
  {
    echo "DATABASE_URL=$DATABASE_URL"
    echo "AUTH_SECRET=$(openssl rand -hex 32)"
    echo "HTTPS=true"
  } > "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env"
fi

echo "==> 构建并启动容器"
cd "$APP_DIR"
docker compose up -d --build

echo "==> 配置 Nginx 反向代理"
sed "s/kidsledger.com/$DOMAIN/g" "$APP_DIR/deploy/nginx.conf.example" \
  > "/etc/nginx/sites-available/$DOMAIN"
ln -sfn "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "==> 申请 HTTPS 证书"
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" \
  --non-interactive --agree-tos -m "$EMAIL" --redirect

echo ""
echo "✅ 部署完成：https://$DOMAIN"
echo "   示例账号：admin / 123456（林妈妈）、li / 123456（陈爸爸）"
echo "   数据库文件：$APP_DIR/data/dev.db（已挂载持久化，建议定期备份）"
