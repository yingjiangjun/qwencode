# 域名绑定与公网部署

目标：手机通过 **`https://qingdunmier.online/api`** 访问后端，用于微信小程序体验版 / 正式版。

## 现状诊断

- `qingdunmier.online` 的 NS 在阿里云（`dns31.hichina.com` / `dns32.hichina.com`），当前**没有 A 记录**。
- 本机公网出口多次查询为 `58.20.48.164 / .167 / .169`，不稳定，疑似 CGNAT；不建议直接做路由器端口映射。
- 本机 `80` 被 IIS 占用，`443` 被 VMware 占用；不建议在本机直接跑 Caddy/Nginx。
- 微信小程序真机 / 体验版要求 **HTTPS 域名**，并加入 request / uploadFile 合法域名；国内服务器通常还需 ICP 备案。

## 快速部署脚本

项目上传到 `/opt/qwencode` 后，在 ECS 以 root 运行：

```bash
bash /opt/qwencode/deploy/ecs-setup.sh
```

脚本会：

- 安装 Node 22（`node:sqlite` 需要）；
- 安装 Caddy；
- 配置 `qwencode.service` 和 `caddy.service`；
- 反向代理 `https://qingdunmier.online` 到 `127.0.0.1:3000`；
- 尝试放行 80/443。

前提：`/opt/qwencode/server/.env` 已存在，域名 A 记录已指向 ECS，阿里云安全组已放行 80/443。

## 方案 A：阿里云 ECS / 轻量应用服务器（推荐）

适合：希望稳定、长期使用，且已有或愿意购买一台阿里云服务器。

1. **服务器**：Ubuntu 22.04/24.04，2C2G 即可；安全组放行 `22`、`80`、`443`。
2. **DNS**：阿里云解析 → 域名解析 → 添加记录：
   - 记录类型：`A`
   - 主机记录：`@`
   - 记录值：ECS 公网 IP
   - TTL：600
3. **部署后端**：
   ```bash
   # 把仓库（或 server/ + mobile/dist/build/h5）放到 /opt/qwencode
   cd /opt/qwencode/server
   npm ci --omit=dev
   # 创建 .env，填 WECHAT_APPID / WECHAT_SECRET
   node src/index.js
   ```
   建议用 systemd 或 pm2 守护。
4. **HTTPS**：在 ECS 上安装 Caddy，使用 `deploy/Caddyfile`；Caddy 会自动申请 Let's Encrypt 证书。
5. **微信后台**：开发 → 开发管理 → 开发设置 → 服务器域名：
   - request 合法域名：`https://qingdunmier.online`
   - uploadFile 合法域名：`https://qingdunmier.online`
6. **小程序 API 地址**：登录页“服务器设置”填 `https://qingdunmier.online/api`。
7. **ICP 备案**：ECS 在中国大陆时，域名需在阿里云备案；否则 80/443 可能被拦截。

验证：

```bash
curl https://qingdunmier.online/api/health
# {"ok":true,"time":...}
```

## 方案 B：阿里云 ECS 做 FRP 中转（后端留在本机）

适合：不想把代码/数据库迁到 ECS，但愿意用一台 ECS 做公网入口。

- ECS 上跑 `frps` + Caddy；本机跑 `frpc`。
- 域名 A 记录指向 ECS 公网 IP。
- Caddy 反向代理 `127.0.0.1:3000`（frps 把本机 3000 映射到 ECS 的 3000）。
- 安全组放行 `80`、`443`、`7000`；`7000` 建议限制来源 IP，FRP 使用强 token。
- 本机关机/休眠时，线上不可用。

配置文件：`deploy/frps.ini`、`deploy/frpc.ini`。

## 方案 C：Cloudflare Tunnel（不买 ECS）

适合：不想买服务器，愿意把域名 NS 改到 Cloudflare。

1. 在 Cloudflare 添加 `qingdunmier.online`，按提示把阿里云 DNS 的 NS 改成 Cloudflare 的 NS。
2. 本机安装 `cloudflared`：
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create qwencode
   ```
3. 使用 `deploy/cloudflared-config.yml.example` 生成配置，把 `<TUNNEL_ID>` 换成实际值。
4. 路由域名：
   ```powershell
   cloudflared tunnel route dns qwencode qingdunmier.online
   ```
5. 运行：
   ```powershell
   cloudflared tunnel --config cloudflared-config.yml run qwencode
   ```
6. Cloudflare 自动提供 HTTPS；小程序服务器地址填 `https://qingdunmier.online/api`。

注意：

- NS 切换会影响域名下所有解析记录，切换前先确认没有邮箱/其他业务依赖。
- 微信小程序合法域名仍要求可访问的 HTTPS 域名；国内主体/备案要求需按微信后台提示确认。
- 国内访问 Cloudflare 的速度可能不如国内 ECS。

## 微信小程序侧必须做

1. 小程序后台 → 开发 → 开发管理 → 开发设置 → 服务器域名：
   - request 合法域名：`https://qingdunmier.online`
   - uploadFile 合法域名：`https://qingdunmier.online`
2. 登录页“服务器设置”填 `https://qingdunmier.online/api`。
3. 真机/体验版必须使用 HTTPS；`http://` 只能用于开发者工具“不校验合法域名”的本地调试。

## 域名解析记录（阿里云）

| 记录类型 | 主机记录 | 记录值 | 说明 |
|---|---|---|---|
| A | `@` | `<ECS 公网 IP>` | 方案 A / B |
| CNAME | `www` | `qingdunmier.online` | 可选 |

方案 C 由 `cloudflared tunnel route dns` 自动创建 CNAME，不需要手动加 A 记录。

## 需要你确认

1. 你是否有阿里云 ECS / 轻量应用服务器？有的话给我公网 IP、系统、SSH 登录方式（不要发密码，发 SSH 密钥或你自己执行命令）。
2. 如果没有，是否愿意购买一台，或改用 Cloudflare Tunnel？
3. `qingdunmier.online` 是否已完成 ICP 备案？
4. 你是否能登录阿里云解析控制台添加 A 记录？
