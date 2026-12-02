const express = require('express');
const { db, STOCK_CATEGORIES } = require('../db');
const { authMiddleware } = require('../token');

const router = express.Router();
router.use(authMiddleware);

const CATEGORIES = STOCK_CATEGORIES;

// 生成 13 位店内条码（前缀 20 + EAN-13 校验位）
function generateBarcode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let base = '20';
    for (let i = 0; i < 10; i++) base += Math.floor(Math.random() * 10);
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
    const barcode = base + ((10 - (sum % 10)) % 10);
    const exists = db.prepare('SELECT 1 FROM products WHERE barcode = ?').get(barcode);
    if (!exists) return barcode;
  }
  throw new Error('条码生成失败，请重试');
}

function normalizeProduct(body) {
  const p = {};
  p.barcode = String(body.barcode ?? '').trim();
  p.name = String(body.name ?? '').trim();
  p.category = CATEGORIES.includes(body.category) ? body.category : CATEGORIES[0];
  p.color = String(body.color ?? '').trim();
  p.size = String(body.size ?? '').trim();
  p.style_no = String(body.style_no ?? '').trim();
  p.image_url = String(body.image_url ?? '').trim();
  p.price = Number(body.price) || 0;
  p.min_stock = Math.max(0, Math.floor(Number(body.min_stock) || 0));
  return p;
}

// GET /api/products?keyword=&category=&page=&pageSize=
router.get('/', (req, res) => {
  const keyword = String(req.query.keyword ?? '').trim();
  const category = String(req.query.category ?? '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 20));

  const conditions = [];
  const params = [];
  if (keyword) {
    conditions.push('(barcode LIKE ? OR name LIKE ? OR style_no LIKE ? OR category LIKE ? OR color LIKE ?)');
    const like = `%${keyword}%`;
    params.push(like, like, like, like, like);
  }
  if (CATEGORIES.includes(category)) {
    conditions.push('category = ?');
    params.push(category);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS c FROM products ${where}`).get(...params).c;
  const list = db
    .prepare(`SELECT * FROM products ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);

  res.json({ list, total, page, pageSize });
});

// GET /api/products/category-stats —— 五个分类的库存统计（无商品的分类补 0）
router.get('/category-stats', (req, res) => {
  const rows = db
    .prepare('SELECT category, COUNT(*) AS skuCount, IFNULL(SUM(stock_qty), 0) AS stockQty FROM products GROUP BY category')
    .all();
  const byCategory = new Map(rows.map((row) => [row.category, row]));

  const stats = CATEGORIES.map((category) => {
    const row = byCategory.get(category);
    return {
      category,
      skuCount: row ? row.skuCount : 0,
      stockQty: row ? row.stockQty : 0
    };
  });
  const total = stats.reduce(
    (acc, item) => ({ skuCount: acc.skuCount + item.skuCount, stockQty: acc.stockQty + item.stockQty }),
    { skuCount: 0, stockQty: 0 }
  );

  res.json({ stats, total });
});

// GET /api/products/barcode/:code —— 扫码查询
router.get('/barcode/:code', (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE barcode = ?').get(req.params.code.trim());
  if (!product) {
    return res.status(404).json({ error: '商品不存在，请先新增该商品' });
  }
  res.json({ product });
});

// POST /api/products —— 新增（条码为空则自动生成；可带初始库存）
router.post('/', (req, res) => {
  const p = normalizeProduct(req.body || {});
  if (!p.name) return res.status(400).json({ error: '商品名称不能为空' });

  if (!p.barcode) p.barcode = generateBarcode();
  const exists = db.prepare('SELECT id FROM products WHERE barcode = ?').get(p.barcode);
  if (exists) return res.status(409).json({ error: `条码 ${p.barcode} 已存在` });

  const initStock = Math.max(0, Math.floor(Number((req.body || {}).init_stock) || 0));
  const now = Date.now();
  const result = db
    .prepare(`
      INSERT INTO products (barcode, name, category, color, size, style_no, image_url, price, min_stock, stock_qty, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(p.barcode, p.name, p.category, p.color, p.size, p.style_no, p.image_url, p.price, p.min_stock, initStock, now, now);

  if (initStock > 0) {
    db.prepare(`
      INSERT INTO records (type, product_id, barcode, quantity, before_qty, after_qty, operator, note, created_at)
      VALUES ('in', ?, ?, ?, 0, ?, ?, '初始入库', ?)
    `).run(result.lastInsertRowid, p.barcode, initStock, initStock, req.user.name, now);
  }

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ product });
});

// PUT /api/products/:id
router.put('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const old = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!old) return res.status(404).json({ error: '商品不存在' });

  const p = normalizeProduct(req.body || {});
  if (!p.name) return res.status(400).json({ error: '商品名称不能为空' });
  if (!p.barcode) p.barcode = old.barcode;

  const dup = db.prepare('SELECT id FROM products WHERE barcode = ? AND id != ?').get(p.barcode, id);
  if (dup) return res.status(409).json({ error: `条码 ${p.barcode} 已被其他商品使用` });

  db.prepare(`
    UPDATE products SET barcode = ?, name = ?, category = ?, color = ?, size = ?, style_no = ?, image_url = ?, price = ?, min_stock = ?, updated_at = ?
    WHERE id = ?
  `).run(p.barcode, p.name, p.category, p.color, p.size, p.style_no, p.image_url, p.price, p.min_stock, Date.now(), id);

  res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(id) });
});

// DELETE /api/products/:id —— 有流水或库存时禁止删除
router.delete('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const old = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!old) return res.status(404).json({ error: '商品不存在' });
  if (old.stock_qty > 0) return res.status(400).json({ error: '该商品仍有库存，请先出库后再删除' });
  const recordCount = db.prepare('SELECT COUNT(*) AS c FROM records WHERE product_id = ?').get(id).c;
  if (recordCount > 0) return res.status(400).json({ error: '该商品已有出入库流水，无法删除' });

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.json({ ok: true });
});

module.exports = router;
