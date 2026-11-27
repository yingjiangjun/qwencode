const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { authMiddleware } = require('../token');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'public', 'products');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = MIME_EXT[file.mimetype] || '.jpg';
    cb(null, `product-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (MIME_EXT[file.mimetype]) return cb(null, true);
    cb(new Error('仅支持 JPG / PNG / WebP 图片'));
  }
});

router.use(authMiddleware);

// POST /api/uploads/product-image
// multipart/form-data，字段名 file
router.post('/product-image', (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 5MB' : (err.message || '上传失败');
      return res.status(400).json({ error: message });
    }
    if (!req.file) {
      return res.status(400).json({ error: '请选择图片文件' });
    }
    res.status(201).json({
      url: `/static/products/${req.file.filename}`,
      filename: req.file.filename,
      size: req.file.size
    });
  });
});

module.exports = router;
