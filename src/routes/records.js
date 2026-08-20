const express = require('express');
const { db } = require('../db');
const { authMiddleware } = require('../token');

const router = express.Router();
router.use(authMiddleware);

// GET /api/records?type=in|out&date=YYYY-MM-DD&keyword=&productId=&page=&pageSize=
router.get('/', (req, res) => {
  const type = req.query.type === 'in' || req.query.type === 'out' ? req.query.type : null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date ?? '')) ? req.query.date : null;
  const keyword = String(req.query.keyword ?? '').trim();
  const productId = parseInt(req.query.productId, 10) || null;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 20));

  const conditions = [];
  const params = [];

  if (type) {
    conditions.push('r.type = ?');
    params.push(type);
  }
  if (date) {
    const start = new Date(`${date}T00:00:00`).getTime();
    const end = start + 24 * 60 * 60 * 1000;
    conditions.push('r.created_at >= ? AND r.created_at < ?');
    params.push(start, end);
  }
  if (productId) {
    conditions.push('r.product_id = ?');
    params.push(productId);
  }
  if (keyword) {
    conditions.push('(r.barcode LIKE ? OR r.operator LIKE ? OR p.name LIKE ?)');
    const like = `%${keyword}%`;
    params.push(like, like, like);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = db
    .prepare(`SELECT COUNT(*) AS c FROM records r LEFT JOIN products p ON p.id = r.product_id ${where}`)
    .get(...params).c;
  const list = db
    .prepare(`
      SELECT r.*, p.name AS product_name, p.category, p.color, p.size
      FROM records r
      LEFT JOIN products p ON p.id = r.product_id
      ${where}
      ORDER BY r.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, pageSize, (page - 1) * pageSize);

  res.json({ list, total, page, pageSize });
});

module.exports = router;
