#!/usr/bin/env bash
# 在 ECS 上以 root 运行：bash /opt/qwencode/deploy/ecs-setup.sh
# 前提：
#   1. 项目已上传到 /opt/qwencode（至少包含 server/ 和 mobile/dist/build/h5）
#   2. /opt/qwencode/server/.env 已存在（WECHAT_APPID / WECHAT_SECRET）
#   3. 域名 A 记录已指向本机公网 IP
set -euo pipefail

APP_DIR=/opt/qwencode
DOMAIN=qingdunmier.online

if [ ! -d "$APP_DIR/server" ]; then
  echo "缺少 $APP_DIR/server，请先上传项目"
  exit 1
fi
if [ ! -f "$APP_DIR/server/.env" ]; then
  echo "缺少 $APP_DIR/server/.env，请先上传或创建"
  exit 1
fi

export PATH=/opt/node/bin:/usr/local/bin:$PATH

# ---------- Node 22 ----------
if ! command -v node >/dev/null 2>&1 || ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"; then
  echo "[1/5] 安装 Node 22 ..."
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) NARCH=linux-x64 ;;
    aarch64) NARCH=linux-arm64 ;;
    *) echo "不支持的架构: $ARCH"; exit 1 ;;
  esac
  NODE_FILE=$(curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | awk "/$NARCH.tar.xz/ {print \$2; exit}")
  if [ -z "$NODE_FILE" ]; then echo "无法解析 Node 22 下载文件名"; exit 1; fi
  curl -fsSLo /tmp/node.tar.xz "https://nodejs.org/dist/latest-v22.x/$NODE_FILE"
  mkdir -p /opt/node
  tar -xJf /tmp/node.tar.xz -C /opt/node --strip-components=1
  ln -sf /opt/node/bin/node /usr/local/bin/node
  ln -sf /opt/node/bin/npm /usr/local/bin/npm
  ln -sf /opt/node/bin/npx /usr/local/bin/npx
fi
echo "Node: $(node -v)"

# ---------- Caddy ----------
if ! command -v caddy >/dev/null 2>&1; then
  echo "[2/5] 安装 Caddy ..."
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) CARCH=amd64 ;;
    aarch64) CARCH=arm64 ;;
    *) echo "不支持的架构: $ARCH"; exit 1 ;;
  esac
  curl -fsSLo /usr/local/bin/caddy "https://caddyserver.com/api/download?os=linux&arch=$CARCH"
  chmod +x /usr/local/bin/caddy
fi
echo "Caddy: $(caddy version | head -1)"

# ---------- 后端依赖 ----------
echo "[3/5] 安装后端依赖 ..."
cd "$APP_DIR/server"
npm ci --omit=dev

# ---------- systemd：后端 ----------
echo "[4/5] 配置 systemd ..."
cat >/etc/systemd/system/qwencode.service <<EOF
[Unit]
Description=QWEncode WMS API
After=network.target

[Service]
WorkingDirectory=$APP_DIR/server
EnvironmentFile=$APP_DIR/server/.env
ExecStart=/opt/node/bin/node src/index.js
Restart=always
RestartSec=3
User=root

[Install]
WantedBy=multi-user.target
EOF

# ---------- Caddyfile + systemd：Caddy ----------
mkdir -p /etc/caddy
cat >/etc/caddy/Caddyfile <<EOF
$DOMAIN {
    encode gzip
    reverse_proxy 127.0.0.1:3000
}
EOF

cat >/etc/systemd/system/caddy.service <<EOF
[Unit]
Description=Caddy
After=network.target

[Service]
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
ExecReload=/usr/local/bin/caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
Restart=on-failure
User=root

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now qwencode
systemctl enable --now caddy

# ---------- 防火墙 ----------
echo "[5/5] 配置防火墙 ..."
if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi
if command -v firewall-cmd >/dev/null 2>&1; then
  firewall-cmd --permanent --add-service=http >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-service=https >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

echo "--- 后端健康检查 ---"
sleep 2
curl -s http://127.0.0.1:3000/api/health || true
echo
echo "--- 服务状态 ---"
systemctl --no-pager --full status qwencode | head -12 || true
systemctl --no-pager --full status caddy | head -12 || true
echo
echo "部署完成。请确认阿里云安全组已放行 80/443，并用以下命令验证："
echo "  curl https://$DOMAIN/api/health"
