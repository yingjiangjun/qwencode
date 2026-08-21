const express = require('express');
const { db } = require('../db');
const { authMiddleware } = require('../token');

const router = express.Router();
router.use(authMiddleware);

// GET /api/dashboard
router.get('/', (req, res) => {
  const skuCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  const totalStock = db.prepare('SELECT IFNULL(SUM(stock_qty), 0) AS s FROM products').get().s;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const ts = todayStart.getTime();

  const todayIn = db
    .prepare("SELECT IFNULL(SUM(quantity), 0) AS s FROM records WHERE type = 'in' AND created_at >= ?")
    .get(ts).s;
  const todayOut = db
    .prepare("SELECT IFNULL(SUM(quantity), 0) AS s FROM records WHERE type = 'out' AND created_at >= ?")
    .get(ts).s;

  const lowStock = db
    .prepare('SELECT * FROM products WHERE stock_qty <= min_stock ORDER BY stock_qty ASC LIMIT 5')
    .all();

  const recent = db
    .prepare(`
      SELECT r.*, p.name AS product_name
      FROM records r
      LEFT JOIN products p ON p.id = r.product_id
      ORDER BY r.id DESC
      LIMIT 8
    `)
    .all();

  res.json({ skuCount, totalStock, todayIn, todayOut, lowStock, recent });
});

module.exports = router;
