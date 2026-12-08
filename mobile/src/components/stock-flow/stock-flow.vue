<template>
  <view class="stock-flow">
    <view class="card">
      <view class="section-title">
        拍照识别
      </view>
      <view class="photo-grid">
        <view class="photo-card" @click="takePhoto('full')">
          <image v-if="fullPhoto" :src="fullPhoto.preview" mode="aspectFill" class="photo" />
          <view v-else class="photo-placeholder">
            <text class="photo-icon">📷</text>
            <text>① 服装全图</text>
          </view>
          <view class="photo-label">{{ fullPhoto ? '重拍全图' : '拍摄全图' }}</view>
        </view>
        <view class="photo-card" @click="takePhoto('label')">
          <image v-if="labelPhoto" :src="labelPhoto.preview" mode="aspectFill" class="photo" />
          <view v-else class="photo-placeholder">
            <text class="photo-icon">🏷️</text>
            <text>② 标签特写</text>
          </view>
          <view class="photo-label">{{ labelPhoto ? '重拍标签' : '拍摄标签' }}</view>
        </view>
      </view>
      <view class="photo-hint">
        {{ isIn
          ? '先拍服装全图，再拍吊牌/洗水标；照片自动压缩后上传，标签上的条码、款号、尺码、颜色用于匹配。'
          : '拍照后自动压缩并上传识别，匹配库存商品后确认数量即可快速出库。' }}
      </view>
      <button class="btn btn-primary btn-block recognize-btn" :disabled="recognizing" @click="recognize">
        {{ recognizing ? '识别中…' : '识别并匹配' }}
      </button>
      <view v-if="recognizeTip" :class="['recognize-tip', recognizeErr ? 'err' : '']">{{ recognizeTip }}</view>
      <view v-if="isIn && newProductFields" class="recognize-tip">
        <view>未在库存中找到该商品，可先新增商品再入库：</view>
        <button class="btn btn-outline btn-sm new-product-btn" @click="goCreateProduct">＋ 新增商品（已预填识别信息）</button>
      </view>
    </view>

    <view class="card">
      <view class="section-title">手动匹配</view>
      <view class="field">
        <text class="label">条码 / 款号 / 商品名</text>
        <input
          v-model="keyword"
          class="input"
          placeholder="输入条码、款号或商品名"
          confirm-type="search"
          @confirm="search"
        />
      </view>
      <view class="row-actions">
        <button class="btn btn-primary" @click="search">查询</button>
        <!-- #ifdef MP-WEIXIN || APP-PLUS -->
        <button class="btn btn-outline" @click="scan">扫码</button>
        <!-- #endif -->
      </view>

      <view v-if="candidates.length" class="candidate-list">
        <view
          v-for="p in candidates"
          :key="p.id"
          :class="['candidate', selected && selected.id === p.id ? 'selected' : '']"
          @click="selectProduct(p)"
        >
          <view class="candidate-main">
            <image
              v-if="p.image_url"
              :src="resolveImage(p.image_url)"
              mode="aspectFill"
              class="candidate-thumb"
            />
            <view v-else class="candidate-thumb candidate-thumb-empty">👕</view>
            <view class="candidate-info">
              <view class="candidate-name">{{ p.name }}</view>
              <view class="muted">
                {{ p.barcode }} · {{ p.category }} · {{ p.color || '-' }} / {{ p.size || '-' }}
              </view>
            </view>
          </view>
          <view class="candidate-stock">库存 {{ p.stock_qty }}</view>
        </view>
      </view>
      <view v-else-if="searched" class="empty">
        {{ isIn ? '没有匹配商品，可拍照识别后新增' : '没有匹配商品，请核对条码或名称' }}
      </view>
    </view>

    <view v-if="selected" class="card">
      <view class="section-title">确认{{ isIn ? '入库' : '出库' }}</view>
      <view class="selected-product">
        <view class="selected-main">
          <image
            v-if="selected.image_url"
            :src="resolveImage(selected.image_url)"
            mode="aspectFill"
            class="selected-thumb"
          />
          <view v-else class="selected-thumb selected-thumb-empty">👕</view>
          <view class="selected-info">
            <view class="selected-name">{{ selected.name }}</view>
            <view class="muted">{{ selected.barcode }} · {{ selected.category }}</view>
            <view class="muted">{{ selected.color || '-' }} / {{ selected.size || '-' }}</view>
            <view class="muted">当前库存 {{ selected.stock_qty }} · 警戒 {{ selected.min_stock }}</view>
          </view>
        </view>
      </view>

      <view class="field">
        <text class="label">数量</text>
        <input v-model="quantity" class="input" type="number" placeholder="大于 0 的整数" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <input
          v-model="note"
          class="input"
          :placeholder="isIn ? '如：采购入库 / 门店补货' : '如：门店销售 / 调拨出库'"
        />
      </view>
      <button class="btn btn-primary btn-block" :disabled="submitting" @click="submit">
        {{ submitting ? '提交中…' : (isIn ? '确认入库' : '确认出库') }}
      </button>

      <view v-if="result" :class="['stock-result', result.error ? 'err' : '']">
        <template v-if="result.error">❌ {{ result.error }}</template>
        <template v-else>
          ✅ <text class="result-strong">{{ isIn ? '入库' : '出库' }}成功</text>
          <view>{{ result.product.name }}（{{ result.product.color }} {{ result.product.size }}）</view>
          <view>
            库存变化：{{ result.record.before_qty }} →
            <text class="result-strong">{{ result.record.after_qty }}</text>
            （本次 {{ isIn ? '+' : '-' }}{{ result.record.quantity }}）
          </view>
          <view class="muted">{{ fmtTime(result.record.created_at) }} · 操作人 {{ result.record.operator }}</view>
        </template>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { stock, products, productByBarcode, resolveImage, recognizePhotos } from '../../common/api'
import { choosePhoto, formatSize, PHOTO_MAX_EDGE } from '../../common/image'

const props = defineProps({
  mode: { type: String, default: 'in' }
})
const emit = defineEmits(['done'])

const isIn = props.mode !== 'out'

const fullPhoto = ref(null)
const labelPhoto = ref(null)
const keyword = ref('')
const candidates = ref([])
const searched = ref(false)
const selected = ref(null)
const quantity = ref(1)
const note = ref('')
const submitting = ref(false)
const result = ref(null)
const recognizing = ref(false)
const recognizeTip = ref('')
const recognizeErr = ref(false)
const newProductFields = ref(null)

async function takePhoto(which) {
  try {
    // 全图压缩得更小以加快上传和识别；标签保持 1280 便于读取条码
    const photo = await choosePhoto({ maxEdge: which === 'full' ? PHOTO_MAX_EDGE.full : PHOTO_MAX_EDGE.label })
    if (which === 'full') fullPhoto.value = photo
    else labelPhoto.value = photo
    const size = formatSize(photo.size)
    recognizeTip.value = size ? `照片已压缩（${size}），点击“识别并匹配”上传` : '照片已就绪，点击“识别并匹配”上传'
    recognizeErr.value = false
  } catch (err) {
    if (err && err.canceled) return
    uni.showToast({ title: err.message || '拍照失败', icon: 'none' })
  }
}

async function recognize() {
  const photos = []
  if (fullPhoto.value) photos.push(fullPhoto.value)
  if (labelPhoto.value) photos.push(labelPhoto.value)
  if (!photos.length) {
    uni.showToast({ title: '请先拍摄服装全图或标签特写', icon: 'none' })
    return
  }
  const labelIndex = labelPhoto.value ? photos.length - 1 : -1
  recognizing.value = true
  recognizeTip.value = '正在上传照片…'
  recognizeErr.value = false
  newProductFields.value = null
  try {
    const data = await recognizePhotos(photos, {
      labelIndex,
      onProgress: (stage, percent) => {
        recognizeTip.value = stage === 'upload'
          ? `正在上传照片… ${percent}%`
          : '照片已上传，正在识别…'
      }
    })
    const f = data.fields || {}

    const summary = []
    if (f.name) summary.push(`名称 ${f.name}`)
    if (f.category) summary.push(`分类 ${f.category}`)
    if (f.color) summary.push(`颜色 ${f.color}`)
    if (f.size) summary.push(`尺码 ${f.size}`)
    if (f.style_no) summary.push(`款号 ${f.style_no}`)
    if (f.barcode) summary.push(`条码 ${f.barcode}`)
    recognizeTip.value = summary.length
      ? `识别结果：${summary.join(' · ')}`
      : '未识别到有效信息，请重拍更清晰的照片'

    // 1) 后端已按条码/款号匹配到已有商品 → 直接选中
    if (data.matched) {
      selectProduct(data.matched)
      return
    }

    // 2) 用条码/款号/名称去查询已有商品，命中候选则让用户确认
    const q = f.barcode || f.style_no || f.name
    if (q) {
      keyword.value = q
      await search()
      if (candidates.value.length) return
    }

    // 3) 入库时未匹配到 → 提供新增入口；出库时只能提示核对
    if (isIn && (f.barcode || f.style_no || f.name)) {
      newProductFields.value = f
    } else if (!isIn) {
      recognizeTip.value = '未在库存中匹配到该商品，请核对条码或先新增商品'
    }
  } catch (err) {
    recognizeErr.value = true
    recognizeTip.value = err.message || '识别失败'
    uni.showToast({ title: err.message || '识别失败', icon: 'none' })
  } finally {
    recognizing.value = false
  }
}

function goCreateProduct() {
  const f = newProductFields.value || {}
  const params = [
    'new=1',
    f.name ? `name=${encodeURIComponent(f.name)}` : '',
    f.category ? `category=${encodeURIComponent(f.category)}` : '',
    f.color ? `color=${encodeURIComponent(f.color)}` : '',
    f.size ? `size=${encodeURIComponent(f.size)}` : '',
    f.style_no ? `style_no=${encodeURIComponent(f.style_no)}` : '',
    f.barcode ? `barcode=${encodeURIComponent(f.barcode)}` : ''
  ].filter(Boolean).join('&')
  uni.navigateTo({ url: `/pages/product-edit/product-edit?${params}` })
}

function scan() {
  uni.scanCode({
    scanType: ['barCode', 'qrCode'],
    success: (res) => {
      keyword.value = res.result || ''
      search()
    },
    fail: () => {}
  })
}

async function search() {
  const q = keyword.value.trim()
  if (!q) {
    uni.showToast({ title: '请输入条码、款号或商品名', icon: 'none' })
    return
  }
  candidates.value = []
  selected.value = null
  result.value = null
  searched.value = false
  try {
    if (/^\d{8,14}$/.test(q)) {
      try {
        const data = await productByBarcode(q)
        candidates.value = [data.product]
        searched.value = true
        return
      } catch {
        // 条码不存在时继续走关键词搜索
      }
    }
    const data = await products({ keyword: q, page: 1, pageSize: 10 })
    candidates.value = data.list
    searched.value = true
  } catch (err) {
    uni.showToast({ title: err.message || '查询失败', icon: 'none' })
  }
}

function selectProduct(p) {
  selected.value = p
  quantity.value = 1
  note.value = ''
  result.value = null
  recognizeTip.value = ''
  recognizeErr.value = false
  newProductFields.value = null
}

async function submit() {
  if (!selected.value) return
  const qty = Number(quantity.value)
  if (!Number.isInteger(qty) || qty <= 0) {
    uni.showToast({ title: '数量必须是大于 0 的整数', icon: 'none' })
    return
  }
  submitting.value = true
  result.value = null
  try {
    const data = await stock(props.mode, {
      barcode: selected.value.barcode,
      quantity: qty,
      note: note.value.trim()
    })
    result.value = data
    selected.value.stock_qty = data.product.stock_qty
    emit('done', data)
    uni.showToast({ title: isIn ? '入库成功' : '出库成功', icon: 'success' })
  } catch (err) {
    result.value = { error: err.message || '操作失败' }
    uni.showToast({ title: err.message || '操作失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}

function fmtTime(ts) {
  if (!ts) return '-'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<style scoped>
.mode-tag {
  font-weight: 400;
}

.recognize-btn {
  margin-top: 20rpx;
}

.new-product-btn {
  margin-top: 16rpx;
  width: 100%;
}

.result-strong {
  font-weight: 700;
}

.candidate-main {
  display: flex;
  align-items: center;
  gap: 16rpx;
  flex: 1;
  min-width: 0;
}

.candidate-thumb {
  width: 96rpx;
  height: 96rpx;
  border-radius: 12rpx;
  flex-shrink: 0;
  background: #f0f2f7;
}

.candidate-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40rpx;
}

.candidate-info {
  flex: 1;
  min-width: 0;
}

.selected-main {
  display: flex;
  gap: 20rpx;
}

.selected-thumb {
  width: 140rpx;
  height: 140rpx;
  border-radius: 16rpx;
  flex-shrink: 0;
  background: #eef0f4;
}

.selected-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 56rpx;
}

.selected-info {
  flex: 1;
  min-width: 0;
}
</style>
