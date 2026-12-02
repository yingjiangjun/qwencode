const path = require('path');
const express = require('express');
const multer = require('multer');
const { authMiddleware } = require('../token');
const { db, STOCK_CATEGORIES } = require('../db');

const router = express.Router();
router.use(authMiddleware);

// 智谱 BigModel 云 API。免费视觉模型按优先级排列，前者失败/限流时自动回退到下一个：
//   glm-4.6v-flash（免费，图生文，高峰期常限流） → glm-4v-flash（免费，稳定）
// 用 ZHIPU_VISION_MODELS（逗号分隔）覆盖；ZHIPU_VISION_MODEL 指定单个模型。
const API_KEY = process.env.ZHIPU_API_KEY || '';
const VISION_MODELS = (
  process.env.ZHIPU_VISION_MODELS ||
  process.env.ZHIPU_VISION_MODEL ||
  'glm-4.6v-flash,glm-4v-flash'
).split(',').map((s) => s.trim()).filter(Boolean);
const API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
const TIMEOUT_MS = 90_000;

const CATEGORIES = STOCK_CATEGORIES;

// 模型常返回具体品类名或季节名（如「衬衫」「羽绒服」），映射回系统五分类
const CATEGORY_ALIAS = {
  春装: ['春装', '春季', '春', '衬衫', '衬衣', '长袖T恤', '长袖t恤', '薄外套', '西裤', '休闲裤', '阔腿裤', '工装裤'],
  夏装: ['夏装', '夏季', '夏', 'T恤', 't恤', '短袖', '短裤', '裙装', '裙子', '连衣裙', '半身裙', '吊带裙', '吊带', '背心', '雪纺', '凉鞋', '防晒'],
  秋装: ['秋装', '秋季', '秋', '卫衣', '牛仔', '针织', '开衫', '风衣', '夹克', '西装', '长裤', '毛衣', '秋裤'],
  冬装: ['冬装', '冬季', '冬', '羽绒', '棉服', '大衣', '保暖', '加厚', '毛呢', '皮草', '冲锋衣'],
  快销: ['快销', '配饰', '帽', '围巾', '手套', '腰带', '包', '墨镜', '内衣', '内裤', '文胸', '袜', '睡衣', '打底', '鞋', '靴', '拖鞋'],
};

function normalizeCategory(value) {
  if (!value) return '';
  const v = String(value).trim();
  if (CATEGORIES.includes(v)) return v;
  for (const [category, aliases] of Object.entries(CATEGORY_ALIAS)) {
    if (aliases.some((alias) => v.includes(alias))) return category;
  }
  return '';
}

const SYSTEM_PROMPT = [
  '你是服装仓库的商品识别助手。用户会提供服装图片（可能包含服装全图，以及吊牌/洗水标特写）。',
  '请从图片中提取商品信息，只返回一个 JSON 对象，不要输出任何解释、markdown 代码块或多余文字。',
  'JSON 字段如下（无法识别的字段填空字符串 ""）：',
  '{"name":"商品名称","category":"分类","color":"颜色","size":"尺码","style_no":"款号/货号","barcode":"条码数字串"}',
  `category 必须是以下之一：${CATEGORIES.join('/')}；无法判断时填空字符串。`,
  '条码要逐位读准，只保留数字；看不清就填空字符串，不要猜。',
].join('\n');

const EXT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    // 部分小程序 / App 上传时 mimetype 为 application/octet-stream，按扩展名兜底
    const ok = /^(image|video)\//.test(file.mimetype || '') || EXT_MIME[path.extname(file.originalname || '').toLowerCase()];
    cb(ok ? null : new Error('仅支持图片或视频文件'), ok);
  },
});

function mimeOf(file) {
  if (/^(image|video)\//.test(file.mimetype || '')) return file.mimetype;
  return EXT_MIME[path.extname(file.originalname || '').toLowerCase()] || 'image/jpeg';
}

function dataUrl(buffer, mime) {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

// formData 里的 images 可能是 JSON 字符串（小程序附加图），也可能是数组（JSON 请求）
function parseImages(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  const text = value.trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    if (typeof parsed === 'string') return [parsed];
  } catch {
    return [text];
  }
  return [];
}

// 把 multipart 文件数组 / JSON body 统一转成 GLM 的 multimodal content 列表
function buildContents(files, body) {
  const contents = [];
  for (const f of files || []) {
    const mime = mimeOf(f);
    const url = dataUrl(f.buffer, mime);
    if (/^video\//.test(mime)) {
      contents.push({ type: 'video_url', video_url: { url } });
    } else {
      contents.push({ type: 'image_url', image_url: { url } });
    }
  }
  for (const img of parseImages(body?.images)) {
    if (typeof img !== 'string' || !img) continue;
    const url = img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}`;
    contents.push({ type: 'image_url', image_url: { url } });
  }
  if (body?.video_url) {
    contents.push({ type: 'video_url', video_url: { url: String(body.video_url) } });
  }
  return contents;
}

async function callVisionOnce(model, contents) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: contents },
        ],
        temperature: 0.1,
      }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) {
      const err = data.error || {};
      let message = err.message || `智谱接口错误 HTTP ${response.status}`;
      if (err.code === '1113') {
        message = '智谱账户余额不足或没有可用资源包，请先到 open.bigmodel.cn 充值';
      } else if (err.code === '1305') {
        message = '该模型当前访问量过大，请稍后再试';
      }
      const error = new Error(message);
      error.code = err.code;
      error.status = response.status;
      throw error;
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('模型未返回识别结果');
    return String(content);
  } finally {
    clearTimeout(timer);
  }
}

async function callVision(contents) {
  if (!API_KEY) {
    throw new Error('未配置 ZHIPU_API_KEY，请在 server/.env 中填写智谱 API Key');
  }
  let lastError = null;
  for (const model of VISION_MODELS) {
    try {
      const content = await callVisionOnce(model, contents);
      return { content, model };
    } catch (err) {
      lastError = err;
      if (VISION_MODELS.length > 1) {
        console.warn(`[recognize] 模型 ${model} 调用失败（${err.message}），回退到下一个模型`);
      }
    }
  }
  throw lastError || new Error('识别失败');
}

function parseFields(text) {
  const empty = { name: '', category: '', color: '', size: '', style_no: '', barcode: '' };
  let obj = null;
  // 优先整段 JSON；否则取第一个 { 到最后一个 } 的子串
  try {
    obj = JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        obj = JSON.parse(text.slice(start, end + 1));
      } catch {
        obj = null;
      }
    }
  }
  if (!obj || typeof obj !== 'object') return { fields: empty, raw: text };
  const pick = (keys) => {
    for (const k of keys) {
      if (obj[k] != null) return String(obj[k]).trim();
    }
    return '';
  };
  const category = normalizeCategory(pick(['category', '品类']));
  return {
    fields: {
      name: pick(['name', '商品名称', 'product_name']),
      category,
      color: pick(['color', '颜色']),
      size: pick(['size', '尺码']),
      style_no: pick(['style_no', '款号', '货号', 'styleNo']),
      barcode: pick(['barcode', '条码', '条形码']).replace(/\D/g, ''),
    },
    raw: text,
  };
}

function matchProduct(fields) {
  if (fields.barcode) {
    const byBarcode = db.prepare('SELECT * FROM products WHERE barcode = ?').get(fields.barcode);
    if (byBarcode) return byBarcode;
  }
  if (fields.style_no) {
    const byStyle = db.prepare('SELECT * FROM products WHERE style_no = ?').get(fields.style_no);
    if (byStyle) return byStyle;
  }
  return null;
}

async function handle(req, res) {
  const contents = buildContents(req.files, req.body || {});
  if (contents.length === 0) {
    return res.status(400).json({ error: '请上传至少一张图片/一个视频，或提供 images/video_url' });
  }
  const fileInfo = (req.files || []).map((f) => `${mimeOf(f)} ${Math.round(f.size / 1024)}KB`).join(', ');
  console.log(`[recognize] 收到 ${contents.length} 项：${fileInfo || 'base64 数据'}`);
  const { content, model } = await callVision(contents);
  const { fields, raw: rawText } = parseFields(content);
  const matched = matchProduct(fields);
  res.json({ fields, matched, model, raw: rawText });
}

// POST /api/recognize
// - multipart/form-data：字段名任意，可一次传多张图/一个视频（前端用 uni.uploadFile）
// - application/json：{ "images": ["<base64 或 dataURL>", ...], "video_url": "https://..." }
router.post('/', (req, res) => {
  if (req.is('multipart/form-data')) {
    upload.any()(req, res, (err) => {
      if (err) {
        const message = err.code === 'LIMIT_FILE_SIZE' ? '文件不能超过 10MB' : (err.message || '上传失败');
        return res.status(400).json({ error: message });
      }
      handle(req, res).catch((e) => {
        res.status(502).json({ error: e.message || '识别失败', code: e.code });
      });
    });
  } else {
    handle(req, res).catch((e) => {
      res.status(502).json({ error: e.message || '识别失败', code: e.code });
    });
  }
});

module.exports = router;
