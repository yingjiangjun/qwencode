const express = require('express');
const crypto = require('crypto');
const { db, verifyPassword, hashPassword } = require('../db');
const { issueToken, authMiddleware } = require('../token');

const router = express.Router();

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: '请输入用户名和密码' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim());
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  const publicUser = { id: user.id, username: user.username, name: user.name, role: user.role };
  res.json({ token: issueToken(user), user: publicUser });
});

// POST /api/auth/wechat-login  { code }
router.post('/wechat-login', async (req, res) => {
  const code = String((req.body || {}).code || '').trim();
  if (!code) {
    return res.status(400).json({ error: '缺少微信登录 code' });
  }

  const appid = process.env.WECHAT_APPID || 'wx7df02bf8d0ad967e';
  const secret = process.env.WECHAT_SECRET || '';
  if (!secret) {
    return res.status(500).json({ error: '服务端未配置 WECHAT_SECRET，请在 server/.env 中填写' });
  }

  let data;
  try {
    const url =
      'https://api.weixin.qq.com/sns/jscode2session' +
      `?appid=${encodeURIComponent(appid)}` +
      `&secret=${encodeURIComponent(secret)}` +
      `&js_code=${encodeURIComponent(code)}` +
      '&grant_type=authorization_code';
    const response = await fetch(url);
    data = await response.json();
  } catch {
    return res.status(502).json({ error: '微信登录服务暂不可用，请稍后重试' });
  }

  if (data.errcode) {
    return res.status(400).json({ error: `微信登录失败：${data.errmsg || data.errcode}` });
  }
  if (!data.openid) {
    return res.status(400).json({ error: '微信登录失败：未返回 openid' });
  }

  const adminOpenids = new Set(
    String(process.env.WECHAT_ADMIN_OPENIDS || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  );
  const desiredRole = adminOpenids.has(data.openid) ? 'admin' : 'staff';

  let user = db.prepare('SELECT * FROM users WHERE openid = ?').get(data.openid);
  if (!user) {
    const username = `wx_${data.openid}`;
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const result = db
      .prepare(
        'INSERT INTO users (username, password_hash, name, role, openid, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(username, hashPassword(randomPassword), '微信用户', desiredRole, data.openid, Date.now());
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  } else if (desiredRole === 'admin' && user.role !== 'admin') {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', user.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }

  const publicUser = { id: user.id, username: user.username, name: user.name, role: user.role };
  res.json({ token: issueToken(user), user: publicUser });
});

// GET /api/auth/me
router.get('/me', authMiddleware, (req, res) => {
  res.json({ user: { uid: req.user.uid, username: req.user.username, name: req.user.name, role: req.user.role } });
});

module.exports = router;
