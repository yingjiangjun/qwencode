const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

// 商品分类（业务分类）：春装 / 夏装 / 秋装 / 冬装 / 快销
const STOCK_CATEGORIES = ['春装', '夏装', '秋装', '冬装', '快销'];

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
    image_url  TEXT NOT NULL DEFAULT '',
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

// 老库迁移：补 image_url 列
const productColumns = db.prepare('PRAGMA table_info(products)').all();
if (!productColumns.some((c) => c.name === 'image_url')) {
  db.exec("ALTER TABLE products ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
}

// 老库迁移：补 openid 列（微信登录）
const userColumns = db.prepare('PRAGMA table_info(users)').all();
if (!userColumns.some((c) => c.name === 'openid')) {
  db.exec('ALTER TABLE users ADD COLUMN openid TEXT');
}
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_openid ON users(openid) WHERE openid IS NOT NULL");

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
      ['6901001001012', '纯棉基础T恤', '夏装', '白色', 'M', 'TS-2026-001', '/static/products/ts-white.jpg', 59.0, 10, 120],
      ['6901001001029', '纯棉基础T恤', '夏装', '黑色', 'L', 'TS-2026-001', '/static/products/ts-black.jpg', 59.0, 10, 96],
      ['6901001002019', '直筒牛仔裤', '秋装', '深蓝', '32', 'KZ-2026-014', '/static/products/jeans.jpg', 199.0, 8, 64],
      ['6901001003016', '连帽卫衣', '秋装', '灰色', 'XL', 'WT-2026-007', '/static/products/hoodie.jpg', 159.0, 6, 42],
      ['6901001004013', '雪纺连衣裙', '夏装', '红色', 'S', 'DR-2026-021', '/static/products/dress.jpg', 259.0, 5, 30],
      ['6901001005010', '商务休闲衬衫', '春装', '浅蓝', '41', 'CS-2026-003', '/static/products/shirt.jpg', 129.0, 8, 3],
      ['6901001006017', '牛仔短裤', '夏装', '浅蓝', 'L', 'SP-2026-009', '/static/products/shorts.jpg', 79.0, 6, 2],
      ['6901001007014', '针织开衫', '秋装', '米白', 'M', 'KT-2026-011', '/static/products/cardigan.jpg', 189.0, 5, 55]
    ];
    const insertProduct = db.prepare(`
      INSERT INTO products (barcode, name, category, color, size, style_no, image_url, price, min_stock, stock_qty, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    db.exec('BEGIN');
    try {
      for (const [barcode, name, category, color, size, styleNo, imageUrl, price, minStock, qty] of samples) {
        insertProduct.run(barcode, name, category, color, size, styleNo, imageUrl, price, minStock, qty, now, now);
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

// 老库补图：按条码回填示例商品图片；不覆盖用户已改过的名称/颜色
const PRODUCT_IMAGES = {
  '6901001001012': '/static/products/ts-white.jpg',
  '6901001001029': '/static/products/ts-black.jpg',
  '6901001002019': '/static/products/jeans.jpg',
  '6901001003016': '/static/products/hoodie.jpg',
  '6901001004013': '/static/products/dress.jpg',
  '6901001005010': '/static/products/shirt.jpg',
  '6901001006017': '/static/products/shorts.jpg',
  '6901001007014': '/static/products/cardigan.jpg'
};

function backfillImages() {
  const updateImage = db.prepare(
    "UPDATE products SET image_url = ? WHERE barcode = ? AND (image_url IS NULL OR image_url = '')"
  );
  for (const [barcode, url] of Object.entries(PRODUCT_IMAGES)) {
    updateImage.run(url, barcode);
  }
  // 素材是红色连衣裙与浅蓝牛仔短裤，把旧示例数据对齐，避免图和 SKU 对不上
  db.prepare(
    "UPDATE products SET color = '红色', image_url = ? WHERE barcode = '6901001004013' AND name = '雪纺连衣裙' AND color = '碎花蓝'"
  ).run('/static/products/dress.jpg');
  db.prepare(
    "UPDATE products SET name = '牛仔短裤', color = '浅蓝', image_url = ? WHERE barcode = '6901001006017' AND name = '运动短裤'"
  ).run('/static/products/shorts.jpg');
}

backfillImages();

// ---------- 旧分类迁移：上衣/裤装/裙装/外套/内衣/鞋靴/配饰/其他 -> 五分类 ----------
// 优先按商品名关键词判断，其次按旧分类兜底，迁移只执行一次（已是新分类的行会跳过）
const LEGACY_CATEGORY_MAP = {
  上衣: '春装',
  裤装: '秋装',
  裙装: '夏装',
  外套: '冬装',
  内衣: '快销',
  鞋靴: '快销',
  配饰: '快销',
  其他: '快销'
};

const CATEGORY_KEYWORD_RULES = [
  ['夏装', ['T恤', 't恤', '短袖', '短裤', '连衣裙', '裙', '吊带', '背心', '雪纺', '凉鞋', '防晒']],
  ['冬装', ['羽绒', '棉服', '大衣', '毛衣', '保暖', '加厚', '毛呢', '皮草', '冲锋衣']],
  ['秋装', ['卫衣', '牛仔', '长裤', '夹克', '风衣', '西装', '针织', '开衫']],
  ['春装', ['衬衫', '衬衣', '长袖']],
  // 快销放最后：避免「连帽卫衣」的“帽”抢先命中配饰规则
  ['快销', ['内衣', '内裤', '文胸', '袜', '睡衣', '帽', '围巾', '手套', '腰带', '包', '墨镜', '鞋', '靴', '拖鞋']]
];

function guessStockCategory(name, legacyCategory) {
  const text = String(name || '');
  for (const [category, keywords] of CATEGORY_KEYWORD_RULES) {
    if (keywords.some((keyword) => text.includes(keyword))) return category;
  }
  return LEGACY_CATEGORY_MAP[legacyCategory] || '快销';
}

function migrateStockCategories() {
  const rows = db.prepare('SELECT id, name, category FROM products').all();
  const update = db.prepare('UPDATE products SET category = ? WHERE id = ?');
  let changed = 0;
  for (const row of rows) {
    if (STOCK_CATEGORIES.includes(row.category)) continue;
    update.run(guessStockCategory(row.name, row.category), row.id);
    changed += 1;
  }
  if (changed > 0) {
    console.log(`[migrate] 已将 ${changed} 个商品的旧分类迁移为：${STOCK_CATEGORIES.join('/')}`);
  }
}

migrateStockCategories();

module.exports = { db, hashPassword, verifyPassword, STOCK_CATEGORIES };
