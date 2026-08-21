/* 服装仓库管理系统 H5 前端（原生 JS，无构建依赖） */

const API = '/api';
const CATEGORIES = ['上衣', '裤装', '裙装', '外套', '内衣', '鞋靴', '配饰', '其他'];
const PAGE_SIZE = 10;

let token = localStorage.getItem('wms_token') || '';
let user = null;
try { user = JSON.parse(localStorage.getItem('wms_user') || 'null'); } catch { /* ignore */ }

let currentTab = 'dashboard';
const state = {
  products: { page: 1, keyword: '' },
  records: { page: 1, type: '', date: '', keyword: '' },
  stock: { type: 'in' }
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

/* ---------- 工具 ---------- */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast${isErr ? ' err' : ''}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), 2200);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout(false);
    throw new Error('登录已过期，请重新登录');
  }
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

/* ---------- 登录 / 退出 ---------- */
function showLogin() {
  $('#login-view').classList.remove('hidden');
  $('#app-view').classList.add('hidden');
}

function showApp() {
  $('#login-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  $('#user-info').textContent = `${user.name}（${user.role === 'admin' ? '管理员' : '仓管员'}）`;
  switchTab(currentTab);
}

async function doLogin(e) {
  e.preventDefault();
  const btn = $('#login-btn');
  btn.disabled = true;
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: {
        username: $('#login-username').value.trim(),
        password: $('#login-password').value
      }
    });
    token = data.token;
    user = data.user;
    localStorage.setItem('wms_token', token);
    localStorage.setItem('wms_user', JSON.stringify(user));
    showApp();
    toast(`欢迎，${user.name}`);
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

function logout(clear = true) {
  if (clear) {
    token = '';
    user = null;
    localStorage.removeItem('wms_token');
    localStorage.removeItem('wms_user');
  }
  showLogin();
}

/* ---------- Tab 切换 ---------- */
function switchTab(tab) {
  currentTab = tab;
  $$('.tab-item').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
  const renderers = { dashboard: renderDashboard, products: renderProducts, stock: renderStock, records: renderRecords };
  renderers[tab]();
}

/* ---------- 看板 ---------- */
async function renderDashboard() {
  const view = $('#view');
  view.innerHTML = '<div class="empty">加载中…</div>';
  try {
    const d = await api('/dashboard');
    const lowRows = d.lowStock.length
      ? d.lowStock.map((p) => `
        <div class="list-row">
          <div>
            <div>${esc(p.name)} <span class="muted">${esc(p.color)} ${esc(p.size)}</span></div>
            <div class="muted">${esc(p.barcode)}</div>
          </div>
          <span class="badge badge-warn">剩 ${p.stock_qty} / 警戒 ${p.min_stock}</span>
        </div>`).join('')
      : '<div class="empty">暂无库存告警 🎉</div>';

    const recentRows = d.recent.length
      ? d.recent.map((r) => `
        <div class="list-row">
          <div>
            <div>${esc(r.product_name || '-')} <span class="badge ${r.type === 'in' ? 'badge-in' : 'badge-out'}">${r.type === 'in' ? '入库' : '出库'}</span></div>
            <div class="muted">${fmtTime(r.created_at)} · ${esc(r.operator)}</div>
          </div>
          <strong>${r.type === 'in' ? '+' : '-'}${r.quantity}</strong>
        </div>`).join('')
      : '<div class="empty">暂无流水</div>';

    view.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="stat-label">SKU 数量</div><div class="stat-value">${d.skuCount}</div></div>
        <div class="stat-card"><div class="stat-label">库存总量</div><div class="stat-value">${d.totalStock}</div></div>
        <div class="stat-card in"><div class="stat-label">今日入库</div><div class="stat-value">+${d.todayIn}</div></div>
        <div class="stat-card out"><div class="stat-label">今日出库</div><div class="stat-value">-${d.todayOut}</div></div>
      </div>
      <div class="card">
        <div class="section-title">⚠️ 库存预警（≤ 警戒线）</div>
        ${lowRows}
      </div>
      <div class="card">
        <div class="section-title">🕒 最近流水</div>
        ${recentRows}
      </div>`;
  } catch (err) {
    view.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

/* ---------- 商品 ---------- */
async function renderProducts() {
  const view = $('#view');
  const { page, keyword } = state.products;
  view.innerHTML = `
    <div class="filter-bar">
      <input id="prod-keyword" type="search" placeholder="搜索：条码 / 名称 / 款号 / 颜色" value="${esc(keyword)}">
      <button class="btn btn-primary" id="prod-search">搜索</button>
      <button class="btn btn-outline" id="prod-add">＋ 新增</button>
    </div>
    <div class="card" id="prod-list-card"><div class="empty">加载中…</div></div>
    <div class="pager" id="prod-pager"></div>`;

  $('#prod-search').onclick = () => {
    state.products.keyword = $('#prod-keyword').value.trim();
    state.products.page = 1;
    loadProducts();
  };
  $('#prod-keyword').onkeydown = (e) => { if (e.key === 'Enter') $('#prod-search').click(); };
  $('#prod-add').onclick = () => openProductModal(null);

  await loadProducts();
}

async function loadProducts() {
  const card = $('#prod-list-card');
  if (!card) return;
  const { page, keyword } = state.products;
  try {
    const data = await api(`/products?keyword=${encodeURIComponent(keyword)}&page=${page}&pageSize=${PAGE_SIZE}`);
    if (!data.list.length) {
      card.innerHTML = '<div class="empty">没有匹配的商品</div>';
      $('#prod-pager').innerHTML = '';
      return;
    }
    const rows = data.list.map((p) => `
      <tr>
        <td>
          <div>${esc(p.name)}</div>
          <div class="muted">${esc(p.barcode)}</div>
        </td>
        <td>${esc(p.category)}</td>
        <td>${esc(p.color)} / ${esc(p.size)}</td>
        <td>${esc(p.style_no || '-')}</td>
        <td>¥${Number(p.price).toFixed(2)}</td>
        <td class="${p.stock_qty <= p.min_stock ? 'stock-low' : ''}">${p.stock_qty}${p.stock_qty <= p.min_stock ? ' ⚠' : ''}</td>
        <td>
          <button class="btn btn-outline btn-sm" data-edit="${p.id}">编辑</button>
          <button class="btn btn-danger-outline btn-sm" data-del="${p.id}">删除</button>
        </td>
      </tr>`).join('');
    card.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>商品 / 条码</th><th>分类</th><th>颜色/尺码</th><th>款号</th><th>价格</th><th>库存</th><th>操作</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    renderPager('#prod-pager', data.total, data.page, (p) => {
      state.products.page = p;
      loadProducts();
    });
    card._list = data.list;
    card.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = () => openProductModal(card._list.find((x) => x.id === Number(b.dataset.edit)));
    });
    card.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        const p = card._list.find((x) => x.id === Number(b.dataset.del));
        if (!confirm(`确认删除商品「${p.name}」？`)) return;
        try {
          await api(`/products/${p.id}`, { method: 'DELETE' });
          toast('已删除');
          loadProducts();
        } catch (err) { toast(err.message, true); }
      };
    });
  } catch (err) {
    card.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

function openProductModal(p) {
  const isEdit = !!p;
  openModal(`
    <h3>${isEdit ? '编辑商品' : '新增商品'}</h3>
    <form id="prod-form">
      <div class="form-grid">
        <div class="field full">
          <label>商品名称 *</label>
          <input name="name" required value="${esc(p?.name || '')}" placeholder="如：纯棉基础T恤">
        </div>
        <div class="field">
          <label>分类</label>
          <select name="category">
            ${CATEGORIES.map((c) => `<option value="${c}" ${p?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>价格（元）</label>
          <input name="price" type="number" min="0" step="0.01" value="${p?.price ?? ''}">
        </div>
        <div class="field">
          <label>颜色</label>
          <input name="color" value="${esc(p?.color || '')}">
        </div>
        <div class="field">
          <label>尺码</label>
          <input name="size" value="${esc(p?.size || '')}">
        </div>
        <div class="field">
          <label>款号</label>
          <input name="style_no" value="${esc(p?.style_no || '')}">
        </div>
        <div class="field">
          <label>警戒库存</label>
          <input name="min_stock" type="number" min="0" value="${p?.min_stock ?? 5}">
        </div>
        <div class="field full">
          <label>条码${isEdit ? '' : '（留空自动生成）'}</label>
          <input name="barcode" value="${esc(p?.barcode || '')}" ${isEdit ? '' : 'placeholder="13 位条码，可留空"'}>
        </div>
        ${isEdit ? '' : `
        <div class="field full">
          <label>初始库存（计入入库流水）</label>
          <input name="init_stock" type="number" min="0" value="0">
        </div>`}
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="modal-cancel">取消</button>
        <button type="submit" class="btn btn-primary">保存</button>
      </div>
    </form>`);

  $('#modal-cancel').onclick = closeModal;
  $('#prod-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    try {
      if (isEdit) {
        await api(`/products/${p.id}`, { method: 'PUT', body });
        toast('已保存');
      } else {
        const data = await api('/products', { method: 'POST', body });
        toast(`已新增，条码 ${data.product.barcode}`);
      }
      closeModal();
      loadProducts();
    } catch (err) { toast(err.message, true); }
  };
}

/* ---------- 出入库 ---------- */
function renderStock() {
  const view = $('#view');
  const t = state.stock.type;
  view.innerHTML = `
    <div class="card">
      <div class="seg">
        <button id="seg-in" class="${t === 'in' ? 'active-in' : ''}">📥 入库</button>
        <button id="seg-out" class="${t === 'out' ? 'active-out' : ''}">📤 出库</button>
      </div>
      <form id="stock-form">
        <div class="field">
          <label>商品条码 *</label>
          <input id="stock-barcode" type="text" inputmode="numeric" required placeholder="扫码或输入 13 位条码" autocomplete="off">
        </div>
        <div class="field">
          <label>数量 *</label>
          <input id="stock-qty" type="number" min="1" step="1" required placeholder="大于 0 的整数" value="1">
        </div>
        <div class="field">
          <label>备注</label>
          <input id="stock-note" type="text" maxlength="200" placeholder="如：采购入库 / 门店补货">
        </div>
        <button type="submit" class="btn btn-primary btn-block" id="stock-submit">${t === 'in' ? '确认入库' : '确认出库'}</button>
      </form>
      <div id="stock-result"></div>
    </div>
    <div class="card muted" style="line-height:1.8">
      提示：连接扫码枪后，扫码会自动填入条码并回车提交；出库数量超过当前库存会被拒绝。
    </div>`;

  $('#seg-in').onclick = () => { state.stock.type = 'in'; renderStock(); $('#stock-barcode').focus(); };
  $('#seg-out').onclick = () => { state.stock.type = 'out'; renderStock(); $('#stock-barcode').focus(); };

  $('#stock-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#stock-submit');
    btn.disabled = true;
    try {
      const type = state.stock.type;
      const data = await api(`/stock/${type}`, {
        method: 'POST',
        body: {
          barcode: $('#stock-barcode').value.trim(),
          quantity: parseInt($('#stock-qty').value, 10),
          note: $('#stock-note').value.trim()
        }
      });
      const p = data.product;
      const r = data.record;
      $('#stock-result').innerHTML = `
        <div class="stock-result">
          ✅ <strong>${type === 'in' ? '入库' : '出库'}成功</strong><br>
          ${esc(p.name)}（${esc(p.color)} ${esc(p.size)}）<br>
          库存变化：${r.before_qty} → <strong>${r.after_qty}</strong>（本次 ${type === 'in' ? '+' : '-'}${r.quantity}）<br>
          <span class="muted">${fmtTime(r.created_at)} · 操作人 ${esc(r.operator)}</span>
        </div>`;
      $('#stock-barcode').value = '';
      $('#stock-qty').value = '1';
      $('#stock-note').value = '';
      $('#stock-barcode').focus();
    } catch (err) {
      $('#stock-result').innerHTML = `<div class="stock-result" style="background:#fdebec">❌ ${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  };

  $('#stock-barcode').focus();
}

/* ---------- 流水 ---------- */
async function renderRecords() {
  const view = $('#view');
  const f = state.records;
  view.innerHTML = `
    <div class="filter-bar">
      <select id="rec-type">
        <option value="">全部类型</option>
        <option value="in" ${f.type === 'in' ? 'selected' : ''}>入库</option>
        <option value="out" ${f.type === 'out' ? 'selected' : ''}>出库</option>
      </select>
      <input id="rec-date" type="date" value="${esc(f.date)}">
      <input id="rec-keyword" type="search" placeholder="条码/商品/操作人" value="${esc(f.keyword)}">
    </div>
    <div class="filter-bar">
      <button class="btn btn-primary" id="rec-search" style="flex:1">筛选</button>
      <button class="btn btn-outline" id="rec-reset" style="flex:1">重置</button>
    </div>
    <div class="card" id="rec-list-card"><div class="empty">加载中…</div></div>
    <div class="pager" id="rec-pager"></div>`;

  $('#rec-search').onclick = () => {
    state.records.type = $('#rec-type').value;
    state.records.date = $('#rec-date').value;
    state.records.keyword = $('#rec-keyword').value.trim();
    state.records.page = 1;
    loadRecords();
  };
  $('#rec-reset').onclick = () => {
    state.records = { page: 1, type: '', date: '', keyword: '' };
    renderRecords();
  };

  await loadRecords();
}

async function loadRecords() {
  const card = $('#rec-list-card');
  if (!card) return;
  const f = state.records;
  const qs = new URLSearchParams({ page: f.page, pageSize: PAGE_SIZE });
  if (f.type) qs.set('type', f.type);
  if (f.date) qs.set('date', f.date);
  if (f.keyword) qs.set('keyword', f.keyword);
  try {
    const data = await api(`/records?${qs}`);
    if (!data.list.length) {
      card.innerHTML = '<div class="empty">没有匹配的流水</div>';
      $('#rec-pager').innerHTML = '';
      return;
    }
    const rows = data.list.map((r) => `
      <tr>
        <td><span class="badge ${r.type === 'in' ? 'badge-in' : 'badge-out'}">${r.type === 'in' ? '入库' : '出库'}</span></td>
        <td>
          <div>${esc(r.product_name || '-')}</div>
          <div class="muted">${esc(r.barcode)}</div>
        </td>
        <td><strong>${r.type === 'in' ? '+' : '-'}${r.quantity}</strong></td>
        <td>${r.before_qty} → ${r.after_qty}</td>
        <td>${esc(r.operator)}</td>
        <td>
          <div>${fmtTime(r.created_at)}</div>
          <div class="muted">${esc(r.note || '')}</div>
        </td>
      </tr>`).join('');
    card.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>类型</th><th>商品 / 条码</th><th>数量</th><th>变化</th><th>操作人</th><th>时间 / 备注</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    renderPager('#rec-pager', data.total, data.page, (p) => {
      state.records.page = p;
      loadRecords();
    });
  } catch (err) {
    card.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
  }
}

/* ---------- 公共组件 ---------- */
function renderPager(sel, total, page, onPage) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const el = $(sel);
  if (!el) return;
  if (pages <= 1) { el.innerHTML = `<span>共 ${total} 条</span>`; return; }
  el.innerHTML = `
    <button class="btn btn-outline btn-sm" id="pg-prev" ${page <= 1 ? 'disabled' : ''}>上一页</button>
    <span>${page} / ${pages}（共 ${total} 条）</span>
    <button class="btn btn-outline btn-sm" id="pg-next" ${page >= pages ? 'disabled' : ''}>下一页</button>`;
  $('#pg-prev').onclick = () => onPage(page - 1);
  $('#pg-next').onclick = () => onPage(page + 1);
}

function openModal(html) {
  $('#modal-box').innerHTML = html;
  $('#modal-mask').classList.remove('hidden');
}

function closeModal() {
  $('#modal-mask').classList.add('hidden');
  $('#modal-box').innerHTML = '';
}

/* ---------- 初始化 ---------- */
$('#login-form').addEventListener('submit', doLogin);
$('#logout-btn').addEventListener('click', () => logout(true));
$$('.tab-item').forEach((el) => el.addEventListener('click', () => switchTab(el.dataset.tab)));
$('#modal-mask').addEventListener('click', (e) => {
  if (e.target === $('#modal-mask')) closeModal();
});

(async function init() {
  if (token) {
    try {
      const data = await api('/auth/me');
      user = data.user;
      showApp();
      return;
    } catch { /* token 失效走登录 */ }
  }
  showLogin();
})();
