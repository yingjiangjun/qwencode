const path = require('path');
const fs = require('fs');
const express = require('express');

require('./db'); // 初始化数据库与种子数据

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

// CORS（允许 H5 开发服务器跨域访问）
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// 简单访问日志
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api')) {
      console.log(`${req.method} ${req.path} -> ${res.statusCode} (${Date.now() - start}ms)`);
    }
  });
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/records', require('./routes/records'));
app.use('/api/dashboard', require('./routes/dashboard'));

// 未知 API 路径
app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));

// 生产环境：若存在 H5 构建产物则直接托管（单进程部署）
const h5Dist = path.join(__dirname, '..', '..', 'app', 'dist', 'build', 'h5');
if (fs.existsSync(h5Dist)) {
  app.use(express.static(h5Dist));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(h5Dist, 'index.html')));
  console.log(`[static] 已托管 H5 构建产物: ${h5Dist}`);
}

// 统一错误处理
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || '服务器内部错误' });
});

app.listen(PORT, () => {
  console.log(`服装仓库管理系统 API 已启动: http://127.0.0.1:${PORT}`);
  console.log('默认账号: admin/123456（管理员）、staff/123456（仓管员）');
});
