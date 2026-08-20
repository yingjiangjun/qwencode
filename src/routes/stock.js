const express = require('express');
const { db } = require('../db');
const { authMiddleware } = require('../token');

const router = express.Router();
router.use(authMiddleware);

function parseStockBody(req) {
  const body = req.body || {};
  const barcode = String(body.barcode ?? '').trim();
  const quantity = Math.floor(Number(body.quantity));
  const note = String(body.note ?? '').trim().slice(0, 200);
  return { barcode, quantity, note };
}

function applyStockMovement(type, { barcode, quantity, note }, operator) {
  if (!barcode) throw httpError(400, '请提供商品条码');
  if (!Number.isFinite(quantity) || quantity <= 0) throw httpError(400, '数量必须是大于 0 的整数');

  db.exec('BEGIN');
  try {
    const product = db.prepare('SELECT * FROM products WHERE barcode = ?').get(barcode);
    if (!product) throw httpError(404, '商品不存在，请先新增该商品');

    const before = product.stock_qty;
    let after;
    if (type === 'in') {
      after = before + quantity;
    } else {
      if (before < quantity) throw httpError(400, `库存不足：当前库存 ${before}，本次出库 ${quantity}`);
      after = before - quantity;
    }

    const now = Date.now();
    db.prepare('UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ?').run(after, now, product.id);
    db.prepare(`
      INSERT INTO records (type, product_id, barcode, quantity, before_qty, after_qty, operator, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(type, product.id, barcode, quantity, before, after, operator, note, now);

    db.exec('COMMIT');
    return {
      product: db.prepare('SELECT * FROM products WHERE id = ?').get(product.id),
      record: db.prepare('SELECT * FROM records WHERE product_id = ? ORDER BY id DESC LIMIT 1').get(product.id)
    };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// POST /api/stock/in —— 扫码入库
router.post('/in', (req, res, next) => {
  try {
    const result = applyStockMovement('in', parseStockBody(req), req.user.name);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

// POST /api/stock/out —— 扫码出库
router.post('/out', (req, res, next) => {
  try {
    const result = applyStockMovement('out', parseStockBody(req), req.user.name);
    res.json(result);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
