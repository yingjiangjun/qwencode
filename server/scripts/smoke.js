/* 后端 API 冒烟测试：node scripts/smoke.js （需先启动服务） */
const BASE = process.env.API_BASE || 'http://127.0.0.1:3000/api';

let passed = 0;
let failed = 0;

function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

async function req(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* 无 JSON 体 */
  }
  return { status: res.status, data };
}

(async () => {
  console.log('— 健康检查 / 认证 —');
  let r = await req('/health');
  check('GET /health', r.status === 200 && r.data.ok === true);

  r = await req('/auth/login', { method: 'POST', body: { username: 'admin', password: 'wrong' } });
  check('登录密码错误返回 401', r.status === 401);

  r = await req('/auth/login', { method: 'POST', body: { username: 'admin', password: '123456' } });
  check('admin 登录成功', r.status === 200 && !!r.data.token);
  const token = r.data.token;

  r = await req('/dashboard');
  check('未带 token 访问被拒(401)', r.status === 401);

  console.log('— 仪表盘 —');
  r = await req('/dashboard', { token });
  check(
    '仪表盘数据完整',
    r.status === 200 && r.data.skuCount > 0 && r.data.totalStock > 0 && Array.isArray(r.data.lowStock)
  );

  console.log('— 商品 —');
  r = await req('/products?keyword=T恤', { token });
  check('商品搜索', r.status === 200 && r.data.list.length >= 2);

  r = await req('/products?category=' + encodeURIComponent('夏装'), { token });
  check('按分类筛选商品', r.status === 200 && r.data.list.every((p) => p.category === '夏装'));

  r = await req('/products/category-stats', { token });
  check(
    '五分类库存统计',
    r.status === 200 &&
      r.data.stats.length === 5 &&
      r.data.stats.every((s) => typeof s.stockQty === 'number' && typeof s.skuCount === 'number')
  );

  r = await req('/products/barcode/6901001001012', { token });
  check('条码精确查询', r.status === 200 && r.data.product.name === '纯棉基础T恤');

  r = await req('/products/barcode/0000000000000', { token });
  check('条码不存在返回 404', r.status === 404);

  console.log('— 出入库 —');
  const barcode = '6901001001012';
  const before = (await req(`/products/barcode/${barcode}`, { token })).data.product.stock_qty;

  r = await req('/stock/in', { method: 'POST', token, body: { barcode, quantity: 10, note: '采购入库' } });
  check('入库 +10', r.status === 200 && r.data.product.stock_qty === before + 10);

  r = await req('/stock/out', { method: 'POST', token, body: { barcode, quantity: 4, note: '门店补货' } });
  check('出库 -4', r.status === 200 && r.data.product.stock_qty === before + 6);

  r = await req('/stock/out', { method: 'POST', token, body: { barcode, quantity: 99999 } });
  check('超额出库被拒(400)', r.status === 400 && /库存不足/.test(r.data.error));

  r = await req('/stock/in', { method: 'POST', token, body: { barcode: '0000000000000', quantity: 1 } });
  check('未知条码入库被拒(404)', r.status === 404);

  console.log('— 商品新增/编辑/删除 —');
  r = await req('/products', {
    method: 'POST',
    token,
    body: { name: '冒烟测试羽绒服', category: '冬装', color: '黑', size: 'L', price: 399, min_stock: 2, init_stock: 5 }
  });
  check('新增商品(自动生成条码)', r.status === 201 && /^\d{13}$/.test(r.data.product.barcode));
  const newId = r.data.product.id;
  const newBarcode = r.data.product.barcode;
  check('初始库存计入流水', r.data.product.stock_qty === 5);

  r = await req(`/products/${newId}`, { method: 'PUT', token, body: { name: '冒烟测试羽绒服v2', category: '冬装', price: 459, min_stock: 2 } });
  check('编辑商品', r.status === 200 && r.data.product.name === '冒烟测试羽绒服v2');

  r = await req(`/products/${newId}`, { method: 'DELETE', token });
  check('有流水商品禁止删除', r.status === 400);

  // 清空其库存后仍因有流水无法删除 -> 再造一个无流水商品验证可删除
  r = await req('/products', { method: 'POST', token, body: { name: '临时商品', category: '快销' } });
  const tmpId = r.data.product.id;
  r = await req(`/products/${tmpId}`, { method: 'DELETE', token });
  check('无流水商品可删除', r.status === 200 && r.data.ok === true);

  console.log('— 流水 —');
  r = await req('/records?type=in&pageSize=5', { token });
  check('流水筛选入库', r.status === 200 && r.data.list.every((x) => x.type === 'in'));

  // 服务端按本地日历日筛选，这里须用本地日期（toISOString 是 UTC，凌晨会差一天）
  const today = new Date().toLocaleDateString('sv-SE');
  r = await req(`/records?date=${today}`, { token });
  check('按日期筛选流水', r.status === 200 && r.data.list.length >= 2);

  r = await req(`/records?productId=${newId}`, { token });
  check('按商品筛选流水(含初始入库)', r.status === 200 && r.data.list.some((x) => x.note === '初始入库'));

  console.log(`\n结果: ${passed} 通过, ${failed} 失败`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('冒烟测试异常:', e);
  process.exit(1);
});
