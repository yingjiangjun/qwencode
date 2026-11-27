# qwencode 移动端（uni-app）

一套 Vue 3 代码，目标同时覆盖：

- H5（手机浏览器 / 内嵌网页）
- 微信小程序
- Android App
- iOS App

核心新增：**拍照入库 / 出库**。先拍服装全图，再拍标签特写，用标签上的条码 / 款号 / 尺码 / 颜色匹配商品。

## 当前实现

- 登录、库存看板、商品列表、商品新增/编辑、拍照出入库、流水查询。
- 拍照：`uni.chooseImage`，全图与标签图各一张，可重拍。
- 匹配：当前为 **Mock 模式 + 手动输入**。
  - 手动输入条码、款号或商品名；
  - 13 位条码走精确查询 `/api/products/barcode/:code`；
  - 其他关键词走 `/api/products?keyword=` 模糊搜索；
  - 选中候选后，调用现有 `/api/stock/in` 或 `/api/stock/out`。
- 微信小程序 / App 额外显示“扫码”按钮（`uni.scanCode`），H5 不显示。
- 真实 OCR / 视觉识别接口已预留：`src/common/config.js` 的 `VISION_MOCK`。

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
│   │   ├── api.js              请求封装、登录、商品、库存、流水 API
│   │   └── config.js           API 地址、VISION_MOCK 开关
│   └── pages/
│       ├── login/              登录 + 服务器地址
│       ├── dashboard/          看板
│       ├── products/           商品列表 / 搜索
│       ├── product-edit/       商品新增 / 编辑
│       ├── stock/              拍照出入库（核心）
│       └── records/            流水查询
├── vite.config.js              /api 代理
└── package.json
```

## 接入真实 OCR / 视觉识别

当前 `recognize()` 在 Mock 模式下只提示手动输入，不会读取照片。接入真实服务时按下面做：

1. 后端新增 `POST /api/vision/recognize`，接收两张图片（multipart）：
   - `full_image`：服装全图；
   - `label_image`：标签特写。
2. 后端调用 OCR / 多模态模型，返回：
   ```json
   {
     "barcode": "6901001001012",
     "style_no": "TS-2026-001",
     "size": "M",
     "color": "白色",
     "text": "识别出的原始文本",
     "candidates": []
   }
   ```
3. 前端把 `VISION_MOCK` 改为 `false`，在 `recognize()` 中：
   - 用 `uni.uploadFile` 上传两张图；
   - 用返回的 `barcode` 或 `style_no` 填入 `keyword`；
   - 调用现有 `search()` 展示候选，用户确认后提交出入库。
4. 建议的识别服务：
   - 腾讯云 OCR：通用印刷体 / 条码识别，和微信生态近；
   - 百度 OCR：中文标签文字识别；
   - 阿里云百炼 Qwen-VL：同时读标签、看服装属性，适合做全图属性兜底。
5. 标签优先策略：条码/款号是主键；全图用于人工确认，或在标签识别失败时用品类/颜色/款式做候选排序。

如果要把两张照片作为出入库凭证保存，需要后端再加图片上传接口，并在 `records` 表增加 `image_full`、`image_label` 字段；前端在提交库存时带上返回的图片 URL。

## 已知限制

- 当前没有真正的 OCR；“识别并匹配”只提示 Mock 模式，匹配靠手动输入或扫码。
- 微信小程序 AppID、Android 签名、iOS 证书需要你提供/配置，代码里是占位。
- 这套 `mobile/` 是新的 uni-app 工程；原有 `app/dist/build/h5` 仍保留，互不影响。
- 真机调试时后端必须能被手机访问；`127.0.0.1` 只适用于电脑本机 H5。
