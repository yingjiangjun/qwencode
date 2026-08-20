const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'wms.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name          TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'staff',
    created_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    barcode    TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    category   TEXT NOT NULL DEFAULT '其他',
    color      TEXT NOT NULL DEFAULT '',
    size       TEXT NOT NULL DEFAULT '',
    style_no   TEXT NOT NULL DEFAULT '',
    price      REAL NOT NULL DEFAULT 0,
    min_stock  INTEGER NOT NULL DEFAULT 5,
    stock_qty  INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS records (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    type       TEXT NOT NULL CHECK (type IN ('in', 'out')),
    product_id INTEGER NOT NULL REFERENCES products(id),
    barcode    TEXT NOT NULL,
    quantity   INTEGER NOT NULL,
    before_qty INTEGER NOT NULL,
    after_qty  INTEGER NOT NULL,
    operator   TEXT NOT NULL,
    note       TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_records_created ON records(created_at);
  CREATE INDEX IF NOT EXISTS idx_records_product ON records(product_id);
`);

// ---------- 密码哈希（scrypt） ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
}

// ---------- 种子数据 ----------
function seed() {
  const now = Date.now();

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (username, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    insertUser.run('admin', hashPassword('123456'), '仓库管理员', 'admin', now);
    insertUser.run('staff', hashPassword('123456'), '仓管员', 'staff', now);
    console.log('[seed] 已创建默认账号 admin/123456、staff/123456');
  }

  const productCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  if (productCount === 0) {
    const samples = [
      ['6901001001012', '纯棉基础T恤', '上衣', '白色', 'M', 'TS-2026-001', 59.0, 10, 120],
      ['6901001001029', '纯棉基础T恤', '上衣', '黑色', 'L', 'TS-2026-001', 59.0, 10, 96],
      ['6901001002019', '直筒牛仔裤', '裤装', '深蓝', '32', 'KZ-2026-014', 199.0, 8, 64],
      ['6901001003016', '连帽卫衣', '外套', '灰色', 'XL', 'WT-2026-007', 159.0, 6, 42],
      ['6901001004013', '雪纺连衣裙', '裙装', '碎花蓝', 'S', 'DR-2026-021', 259.0, 5, 30],
      ['6901001005010', '商务休闲衬衫', '上衣', '浅蓝', '41', 'CS-2026-003', 129.0, 8, 3],
      ['6901001006017', '运动短裤', '裤装', '黑色', 'L', 'SP-2026-009', 79.0, 6, 2],
      ['6901001007014', '针织开衫', '外套', '米白', 'M', 'KT-2026-011', 189.0, 5, 55]
    ];
    const insertProduct = db.prepare(`
      INSERT INTO products (barcode, name, category, color, size, style_no, price, min_stock, stock_qty, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    db.exec('BEGIN');
    try {
      for (const [barcode, name, category, color, size, styleNo, price, minStock, qty] of samples) {
        insertProduct.run(barcode, name, category, color, size, styleNo, price, minStock, qty, now, now);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    console.log(`[seed] 已创建 ${samples.length} 个示例商品`);
  }
}

seed();

module.exports = { db, hashPassword, verifyPassword };
