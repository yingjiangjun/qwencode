const express = require('express');
const { db, verifyPassword } = require('../db');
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

// GET /api/auth/me
router.get('/me', authMiddleware, (req, res) => {
  res.json({ user: { uid: req.user.uid, username: req.user.username, name: req.user.name, role: req.user.role } });
});

module.exports = router;
