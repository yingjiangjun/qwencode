# qwencode 移动端（uni-app）

一套 Vue 3 代码，目标同时覆盖：

- H5（手机浏览器 / 内嵌网页）
- 微信小程序
- Android App
- iOS App

核心流程：**商品管理页拍照入库、快速出库页拍照出库**。先拍服装全图，再拍标签特写，用标签上的条码 / 款号 / 尺码 / 颜色匹配商品。

## 当前实现

- 登录、库存看板、商品列表（五分类库存统计与筛选）、商品新增/编辑、商品管理内置拍照入库、快速出库、流水查询。
- 商品分类：春装 / 夏装 / 秋装 / 冬装 / 快销；商品管理页顶部展示各分类库存与款数，点击可筛选商品列表。
- 拍照：`uni.chooseImage`，全图与标签图各一张，可重拍；照片在前端压缩（H5 canvas / App 与小程序 `uni.compressImage`，全图最长边 960、标签特写 1280，JPEG 质量约 0.68/60）后以 multipart 上传到 `/api/recognize`，由服务器调用智谱 GLM-4V 识别，`VISION_MOCK` 已关闭。
- 匹配：手动输入条码、款号或商品名；13 位条码走精确查询 `/api/products/barcode/:code`，其他关键词走 `/api/products?keyword=` 模糊搜索。
- 入库在商品管理页完成（`POST /api/stock/in`）；出库在快速出库页完成（`POST /api/stock/out`）。
- 微信小程序 / App 额外显示“扫码”按钮（`uni.scanCode`），H5 不显示。

## 商品缩略图

- `products.image_url` 保存图片地址，示例值为 `/static/products/ts-white.jpg`。
- 图片放在 `server/public/products/`，后端通过 `/static` 托管；H5 开发服务器已在 `vite.config.js` 里代理 `/static`。
- 商品列表、拍照匹配候选、已选商品、看板库存预警都会显示缩略图；商品编辑页有“拍照 / 上传”按钮、图片地址输入框和预览。
- 示例图片来自 Unsplash，来源与许可见 `server/public/products/CREDITS.md`；上线前请替换为真实商品图。
- 新增商品时，在商品编辑页点“拍照 / 上传”，选择图片后会自动上传并填入地址；也可以手填外链，或把文件放到 `server/public/products/` 后填 `/static/products/<文件名>`。
- 如果 H5 单独部署，登录页的“服务器设置”要填后端绝对地址（如 `https://api.example.com/api`），缩略图会自动走同一后端的 `/static`；或者把 H5 构建产物交给后端托管。

### 图片上传接口

```
POST /api/uploads/product-image
Authorization: Bearer <token>
Content-Type: multipart/form-data
字段：file
限制：JPG / PNG / WebP，≤ 5MB
返回：{ "url": "/static/products/product-....jpg", "filename": "...", "size": 22604 }
```

上传文件保存在 `server/public/products/`，由 `/static/products/...` 对外提供。商品编辑页上传后只是填入地址，点“保存”才会写入商品记录。

## 本地运行

先启动原后端：

```powershell
cd C:\claude\qwencode\server
npm start
```

再启动移动端 H5：

```powershell
cd C:\claude\qwencode\mobile
npm install
npm run dev:h5
```

打开 http://localhost:5173 。H5 开发服务器已把 `/api` 代理到 `http://127.0.0.1:3000`，见 `vite.config.js`。

默认账号：

- `admin / 123456`（管理员）
- `staff / 123456`（仓管员）

### 手机 / 小程序访问后端

真机不能访问电脑的 `127.0.0.1`。在登录页点“服务器设置”，填写：

- 同一局域网：`http://<电脑局域网IP>:3000/api`，例如 `http://192.168.9.201:3000/api`
- 生产环境：`https://<你的域名>/api`

微信小程序正式环境要求 HTTPS，并在小程序后台把域名加入 request 合法域名。本地开发可在微信开发者工具勾选“不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书”。

## 微信登录（小程序）

1. AppID 已填入 `src/manifest.json` 的 `mp-weixin.appid`：`wx7df02bf8d0ad967e`。
2. 在 `server/.env` 填 AppSecret：

   ```
   WECHAT_APPID=wx7df02bf8d0ad967e
   WECHAT_SECRET=你的 AppSecret
   ```

   AppSecret 在小程序后台 → 开发 → 开发管理 → 开发设置 → 开发者ID 里查看/重置。只放服务端，不要提交到 git，也不要发到聊天里。
3. 重启后端：`npm run dev`（或重新启动 `node`）。
4. 小程序登录页会显示“微信一键登录”，仅微信小程序端出现；H5 仍用账号密码登录。
5. 微信用户首次登录会自动建账号，默认角色 `staff`。如果要指定管理员，在 `server/.env` 填 `WECHAT_ADMIN_OPENIDS=<openid1>,<openid2>`，登录后自动升为 `admin`。

> 本地模拟器里 `uni.login` 可以拿到 code；后端用 AppID + AppSecret 调 `jscode2session` 换 openid，再签发项目自己的 token。

## 三端构建

| 目标 | 命令 | 产物 |
|---|---|---|
| H5 | `npm run build:h5` | `dist/build/h5` |
| 微信小程序 | `npm run build:mp-weixin` | `dist/build/mp-weixin` |
| App 资源 | `npm run build:app` | `dist/build/app` |

### 微信小程序

1. `src/manifest.json` 的 `mp-weixin.appid` 已填 `wx7df02bf8d0ad967e`；换账号时再改。
2. `npm run build:mp-weixin`。
3. 用微信开发者工具导入 `dist/build/mp-weixin`。
4. 本地模拟器：详情 → 本地设置 → 勾选“不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书”；登录页服务器设置填 `http://127.0.0.1:3000/api`。
5. 真机调试：手机和电脑同一 Wi-Fi，服务器设置填 `http://<电脑局域网IP>:3000/api`，开发者工具同样勾选“不校验合法域名”。

### 体验版

1. 开发者工具点“上传”，填版本号与备注。
2. 小程序后台 → 管理 → 版本管理 → 开发版本 → “选为体验版”。
3. 添加体验成员，成员用微信扫码体验。
4. 注意：体验版在别人手机上访问的是公网，不能访问你电脑的 `127.0.0.1` 或局域网 IP。要让体验成员使用，需要把后端部署到 HTTPS 域名，并配置 request / uploadFile 合法域名；自己用开发者工具模拟器测试则不需要。

### Android / iOS App

`npm run build:app` 生成的是 App 运行资源，不是签名安装包。要得到可安装的 APK / IPA：

1. 用 HBuilderX 打开 `mobile` 目录（或导入项目）。
2. 在 `manifest.json` 里补全应用名称、AppID、图标、权限。
3. HBuilderX → 发行 → 原生 App-云打包：
   - Android：需要 Android 签名证书；
   - iOS：需要 Apple Developer 账号、证书与描述文件。
4. iOS 首次使用相机需要在 HBuilderX 的 iOS 隐私配置中填写 `NSCameraUsageDescription`，例如“用于拍摄服装全图和标签进行出入库”。

Android 相机权限已在 `src/manifest.json` 的 `app-plus.distribute.android.permissions` 中声明；微信小程序相机权限在 `mp-weixin.permission.scope.camera` 中声明。

## 目录

```
mobile/
├── src/
│   ├── App.vue                 全局样式
│   ├── main.js
│   ├── pages.json              页面 / tabBar 配置
│   ├── manifest.json           App / 小程序配置
│   ├── common/
│   │   ├── api.js              请求封装、登录、商品、库存、流水、图片上传识别 API
│   │   ├── image.js            拍照 / 选图 + 压缩（H5 canvas / App 与小程序 compressImage）
│   │   ├── categories.js       五分类常量
│   │   └── config.js           API 地址、VISION_MOCK 开关
│   ├── components/
│   │   └── stock-flow/         拍照识别 + 匹配 + 出入库复用组件
│   └── pages/
│       ├── login/              登录 + 服务器地址
│       ├── dashboard/          看板
│       ├── products/           商品列表 / 搜索 / 分类统计 / 拍照入库
│       ├── product-edit/       商品新增 / 编辑
│       ├── stock/              快速出库
│       └── records/            流水查询
├── vite.config.js              /api 代理
└── package.json
```

## 视觉识别（已接入 GLM-4V）

识别流程：拍照 → 前端按用途压缩（全图最长边 960px、标签 1280px）→ `multipart/form-data` 上传到 `POST /api/recognize`（附带 `label_index` 标明哪张是标签）→ 服务器把图片转成 data URL 调用智谱 BigModel 的 `glm-4.6v-flash`，限流时自动回退到 `glm-4v-flash`。

为降低等待时间，服务端做了这些优化：

- **标签/全图并行识别**：两路同时调用模型，标签上的条码或款号命中库存时立即返回（通常 1 秒内），未命中时合并两路字段；
- **模型对冲**：主模型失败立即切换，1.5 秒未返回则并行启动备用模型，取最先成功的结果；
- **缩短超时**：单次模型调用 15 秒超时，避免长时间卡住；
- **结果缓存**：同一组照片 10 分钟内重复识别直接返回字段（重试、连续点击不再等待）；
- **上传进度**：前端显示上传百分比，上传完成后提示“正在识别”。

`server/.env` 需配置 `ZHIPU_API_KEY`（GLM-4 为云端 API，无需在服务器本地安装模型），可用 `VISION_TIMEOUT_MS`、`VISION_HEDGE_MS`、`VISION_MAX_TOKENS` 调整超时、并行回退间隔和输出上限。接口同时兼容 JSON base64 请求。返回结构：

```json
{
  "fields": {
    "name": "纯棉基础T恤",
    "category": "夏装",
    "color": "白色",
    "size": "M",
    "style_no": "TS-2026-001",
    "barcode": "6901001001012"
  },
  "matched": { "id": 1, "barcode": "6901001001012", "stock_qty": 120 },
  "model": "glm-4.6v-flash"
}
```

匹配策略：

- 条码 / 款号命中已有商品时直接选中；
- 否则用品名做候选搜索；
- 商品管理页的拍照入库在未匹配时可一键新增商品，并预填识别信息。

若要更换其他识别服务，保持上述返回结构即可。

如果要把两张照片作为出入库凭证保存，需要后端再加图片上传接口，并在 `records` 表增加 `image_full`、`image_label` 字段；前端在提交库存时带上返回的图片 URL。

## 已知限制

- 视觉识别依赖智谱 GLM-4V 云 API，需在 `server/.env` 配置 `ZHIPU_API_KEY`；免费模型高峰期可能限流。
- 微信小程序 AppID、Android 签名、iOS 证书需要你提供/配置，代码里是占位。
- 这套 `mobile/` 是新的 uni-app 工程；原有 `app/dist/build/h5` 仍保留，互不影响。
- 真机调试时后端必须能被手机访问；`127.0.0.1` 只适用于电脑本机 H5。
