const path = require('path');
const crypto = require('crypto');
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
const TIMEOUT_MS = Number(process.env.VISION_TIMEOUT_MS) || 15_000;
const HEDGE_DELAY_MS = Number(process.env.VISION_HEDGE_MS) || 1_500;
const MAX_TOKENS = Number(process.env.VISION_MAX_TOKENS) || 128;

// 同一组图片 10 分钟内重复识别直接复用字段（重试/连点不再等待模型）
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 100;
const resultCache = new Map();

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

async function callVisionOnce(model, contents, externalSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', abort, { once: true });
  }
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
        max_tokens: MAX_TOKENS,
      }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) {
      const err = data.error || {};
      console.warn(`[recognize] 上游接口错误 code=${err.code || ''} status=${response.status} message=${err.message || ''}`);
      let message = '识别服务暂不可用，请稍后重试';
      if (err.code === '1305') {
        message = '当前访问量过大，请稍后再试';
      }
      const error = new Error(message);
      error.code = err.code;
      error.status = response.status;
      throw error;
    }
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('未返回识别结果');
    return String(content);
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', abort);
  }
}

// 多模型“对冲”调用：主模型失败立即换下一个；主模型 1.5s 未返回就并行启动下一个，
// 谁先成功用谁，避免被限流或慢模型拖住。
async function callVision(contents, outerSignal) {
  if (!API_KEY) {
    throw new Error('识别服务未配置，请联系管理员');
  }
  if (!VISION_MODELS.length) {
    throw new Error('识别服务未配置，请联系管理员');
  }
  const external = new AbortController();
  const abortExternal = () => external.abort();
  if (outerSignal) {
    if (outerSignal.aborted) external.abort();
    else outerSignal.addEventListener('abort', abortExternal, { once: true });
  }
  return new Promise((resolve, reject) => {
    let next = 0;
    let pending = 0;
    let finished = false;
    let lastError = null;
    let hedgeTimer = null;

    const cleanup = () => {
      clearTimeout(hedgeTimer);
      if (outerSignal) outerSignal.removeEventListener('abort', abortExternal);
    };

    const fail = (err) => {
      if (finished) return;
      lastError = err;
      if (next < VISION_MODELS.length) {
        clearTimeout(hedgeTimer);
        launch();
      } else if (pending === 0) {
        finished = true;
        cleanup();
        const timeout = lastError && lastError.name === 'AbortError';
        reject(timeout ? new Error('识别超时，请重试') : (lastError || new Error('识别失败')));
      }
    };

    const launch = () => {
      if (finished || next >= VISION_MODELS.length) return;
      const model = VISION_MODELS[next++];
      pending += 1;
      callVisionOnce(model, contents, external.signal)
        .then((content) => {
          pending -= 1;
          if (finished) return;
          finished = true;
          cleanup();
          external.abort();
          resolve({ content, model });
        })
        .catch((err) => {
          pending -= 1;
          if (VISION_MODELS.length > 1 && !(outerSignal && outerSignal.aborted)) {
            console.warn(`[recognize] 模型 ${model} 调用失败（${err.message}）`);
          }
          fail(err);
        });
      if (next < VISION_MODELS.length) {
        clearTimeout(hedgeTimer);
        hedgeTimer = setTimeout(() => {
          if (!finished && next < VISION_MODELS.length) launch();
        }, HEDGE_DELAY_MS);
      }
    };

    launch();
  });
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

function cacheKey(contents) {
  return crypto.createHash('sha256').update(JSON.stringify(contents)).digest('hex');
}

function cacheGet(key) {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    resultCache.delete(key);
    return null;
  }
  return hit;
}

function cacheSet(key, value) {
  if (resultCache.size >= CACHE_MAX) {
    const oldest = resultCache.keys().next().value;
    if (oldest) resultCache.delete(oldest);
  }
  resultCache.set(key, { ...value, expires: Date.now() + CACHE_TTL_MS });
}

// 全图负责名称/分类/颜色，标签特写负责条码/款号/尺码
function mergeFields(fullFields, labelFields) {
  const merged = { ...labelFields, ...fullFields };
  for (const key of ['barcode', 'style_no', 'size']) {
    if (labelFields[key]) merged[key] = labelFields[key];
  }
  for (const key of Object.keys(merged)) {
    if (!merged[key] && labelFields[key]) merged[key] = labelFields[key];
  }
  return merged;
}

function parseLabelIndex(value, length) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < length ? n : -1;
}

async function handle(req, res) {
  const started = Date.now();
  const contents = buildContents(req.files, req.body || {});
  if (contents.length === 0) {
    return res.status(400).json({ error: '请上传至少一张图片/一个视频，或提供 images/video_url' });
  }
  const fileInfo = (req.files || []).map((f) => `${mimeOf(f)} ${Math.round(f.size / 1024)}KB`).join(', ');
  console.log(`[recognize] 收到 ${contents.length} 项：${fileInfo || 'base64 数据'}`);

  const labelIndex = parseLabelIndex(req.body?.label_index, contents.length);
  const key = `${cacheKey(contents)}:${labelIndex}`;
  const cached = cacheGet(key);
  if (cached) {
    cacheSet(key, cached);
    const matched = matchProduct(cached.fields);
    console.log(`[recognize] 缓存命中 ${Date.now() - started}ms`);
    return res.json({
      fields: cached.fields, matched, model: cached.model, raw: cached.raw,
      cached: true, elapsed_ms: Date.now() - started,
    });
  }

  let fields = null;
  let model = '';
  let rawText = '';
  let route = 'all';

  // 标签和全图并行识别：标签条码/款号命中库存就立刻返回；
  // 未命中时两路结果都到了再合并，总耗时取较慢的一路，而不是相加。
  if (labelIndex >= 0 && contents.length > 1) {
    route = 'label+full';
    const toResult = (promise) => promise
      .then((r) => ({ ok: true, ...r }))
      .catch((error) => ({ ok: false, error }));
    const labelTask = toResult(callVision([contents[labelIndex]]));
    const others = contents.filter((_, i) => i !== labelIndex);
    const fullAbort = new AbortController();
    const fullTask = others.length
      ? toResult(callVision(others, fullAbort.signal))
      : Promise.resolve(null);

    const labelRes = await labelTask;
    if (labelRes.ok) {
      const labelParsed = parseFields(labelRes.content);
      const labelMatched = matchProduct(labelParsed.fields);
      if (labelMatched) {
        fullAbort.abort(); // 标签已命中，取消还在跑的全图识别，省掉一次模型调用
        fields = labelParsed.fields;
        model = labelRes.model;
        rawText = labelParsed.raw;
        cacheSet(key, { fields, model, raw: rawText });
        console.log(`[recognize] 标签直接命中 ${Date.now() - started}ms`);
        return res.json({
          fields, matched: labelMatched, model, raw: rawText,
          cached: false, elapsed_ms: Date.now() - started,
        });
      }
      const fullRes = await fullTask;
      if (fullRes && fullRes.ok) {
        const fullParsed = parseFields(fullRes.content);
        fields = mergeFields(fullParsed.fields, labelParsed.fields);
        model = fullRes.model;
        rawText = fullParsed.raw;
      } else {
        if (fullRes && fullRes.error) {
          console.warn(`[recognize] 全图识别失败，使用标签字段：${fullRes.error.message}`);
        }
        fields = labelParsed.fields;
        model = labelRes.model;
        rawText = labelParsed.raw;
        route = 'label-only';
      }
    } else {
      console.warn(`[recognize] 标签识别失败，尝试全图字段：${labelRes.error.message}`);
      const fullRes = await fullTask;
      if (fullRes && fullRes.ok) {
        const fullParsed = parseFields(fullRes.content);
        fields = fullParsed.fields;
        model = fullRes.model;
        rawText = fullParsed.raw;
        route = 'full-only';
      } else {
        throw labelRes.error;
      }
    }
  }

  if (!fields) {
    const result = await callVision(contents);
    const parsed = parseFields(result.content);
    fields = parsed.fields;
    model = result.model;
    rawText = parsed.raw;
  }

  const matched = matchProduct(fields);
  cacheSet(key, { fields, model, raw: rawText });
  console.log(`[recognize] 完成 route=${route} matched=${!!matched} ${Date.now() - started}ms`);
  res.json({
    fields, matched, model, raw: rawText,
    cached: false, elapsed_ms: Date.now() - started,
  });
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
