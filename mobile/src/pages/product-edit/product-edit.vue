<template>
  <view class="page">
    <view class="card">
      <view class="recognize-box">
        <view class="section-title">
          拍照识别
        </view>
        <button class="btn btn-outline btn-sm" :disabled="recognizing" @click="recognizeAndFill">
          {{ recognizing ? '识别中…' : '📷 拍照识别自动填表' }}
        </button>
        <view v-if="recognizeTip" :class="['recognize-tip', recognizeErr ? 'err' : '']">{{ recognizeTip }}</view>
      </view>

      <view class="field">
        <text class="label">商品名称 *</text>
        <input v-model="form.name" class="input" placeholder="如：纯棉基础T恤" />
      </view>

      <view class="field">
        <text class="label">分类</text>
        <picker mode="selector" :range="categories" :value="categoryIndex" @change="onCategoryChange">
          <view class="picker-value">{{ form.category }}</view>
        </picker>
      </view>

      <view class="form-grid">
        <view class="field">
          <text class="label">颜色</text>
          <input v-model="form.color" class="input" placeholder="如：白色" />
        </view>
        <view class="field">
          <text class="label">尺码</text>
          <input v-model="form.size" class="input" placeholder="如：M" />
        </view>
        <view class="field">
          <text class="label">款号</text>
          <input v-model="form.style_no" class="input" placeholder="如：TS-2026-001" />
        </view>
        <view class="field">
          <text class="label">价格（元）</text>
          <input v-model="form.price" class="input" type="digit" placeholder="0.00" />
        </view>
        <view class="field">
          <text class="label">警戒库存</text>
          <input v-model="form.min_stock" class="input" type="number" placeholder="5" />
        </view>
        <view class="field">
          <text class="label">条码</text>
          <input v-model="form.barcode" class="input" placeholder="留空自动生成" />
        </view>
        <view v-if="!isEdit" class="field">
          <text class="label">初始库存</text>
          <input v-model="form.init_stock" class="input" type="number" placeholder="0" />
        </view>
      </view>

      <view class="field">
        <text class="label">商品图片</text>
        <view class="image-actions">
          <button class="btn btn-outline btn-sm" :disabled="uploading" @click="chooseAndUpload">
            {{ uploading ? '上传中…' : '拍照 / 上传' }}
          </button>
          <button v-if="form.image_url" class="btn btn-danger btn-sm" @click="clearImage">清除</button>
        </view>
        <input v-model="form.image_url" class="input image-url-input" placeholder="/static/products/xxx.jpg 或 https://..." />
        <text class="image-hint">上传后会保存到 server/public/products/，点“保存”后生效。</text>
      </view>
      <view v-if="form.image_url" class="image-preview">
        <image :src="resolveImage(form.image_url)" mode="aspectFill" class="preview-thumb" />
      </view>

      <button class="btn btn-primary btn-block" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </view>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { createProduct, productByBarcode, updateProduct, resolveImage, getToken, clearAuth, recognizePhotos } from '../../common/api'
import { PRODUCT_CATEGORIES, DEFAULT_CATEGORY } from '../../common/categories'
import { choosePhoto, formatSize } from '../../common/image'
import { getApiBase } from '../../common/config'

const categories = PRODUCT_CATEGORIES
const productId = ref(null)
const isEdit = computed(() => !!productId.value)
const saving = ref(false)
const uploading = ref(false)
const recognizing = ref(false)
const recognizeTip = ref('')
const recognizeErr = ref(false)

const form = reactive({
  name: '',
  category: DEFAULT_CATEGORY,
  color: '',
  size: '',
  style_no: '',
  image_url: '',
  price: '',
  min_stock: 5,
  barcode: '',
  init_stock: 0
})

const categoryIndex = computed(() => Math.max(0, categories.indexOf(form.category)))

onLoad(async (options = {}) => {
  const barcode = options.barcode ? decodeURIComponent(options.barcode) : ''
  const isNew = options.new === '1'

  // 拍照识别 → 新增商品：直接预填识别出的字段，不查询已有商品
  if (isNew) {
    applyPrefill(options, barcode)
    return
  }

  if (!barcode) return
  try {
    const data = await productByBarcode(barcode)
    const p = data.product
    productId.value = p.id
    form.name = p.name
    form.category = categories.includes(p.category) ? p.category : DEFAULT_CATEGORY
    form.color = p.color || ''
    form.size = p.size || ''
    form.style_no = p.style_no || ''
    form.image_url = p.image_url || ''
    form.price = p.price
    form.min_stock = p.min_stock
    form.barcode = p.barcode
  } catch (err) {
    // 条码不存在 → 转为新增，并预填条码，方便直接建档
    applyPrefill(options, barcode)
    uni.showToast({ title: '未找到该条码商品，已按新增处理', icon: 'none' })
  }
})

function applyPrefill(options, barcode) {
  if (options.name) form.name = decodeURIComponent(options.name)
  if (options.category) {
    const category = decodeURIComponent(options.category)
    if (categories.includes(category)) form.category = category
  }
  if (options.color) form.color = decodeURIComponent(options.color)
  if (options.size) form.size = decodeURIComponent(options.size)
  if (options.style_no) form.style_no = decodeURIComponent(options.style_no)
  if (barcode) form.barcode = barcode
}

function onCategoryChange(e) {
  form.category = categories[Number(e.detail.value)] || DEFAULT_CATEGORY
}

function clearImage() {
  form.image_url = ''
}

async function recognizeAndFill() {
  let photo
  try {
    photo = await choosePhoto()
  } catch (err) {
    if (err && err.canceled) return
    uni.showToast({ title: err.message || '拍照失败', icon: 'none' })
    return
  }
  recognizing.value = true
  const size = formatSize(photo.size)
  recognizeTip.value = size ? `照片已压缩（${size}），正在上传…` : '正在上传…'
  recognizeErr.value = false
  try {
    const data = await recognizePhotos([photo], {
      onProgress: (stage, percent) => {
        recognizeTip.value = stage === 'upload'
          ? `正在上传照片… ${percent}%`
          : '照片已上传，正在识别…'
      }
    })
    const f = data.fields || {}
    let changed = false
    // form 是 reactive 对象，直接赋值
    if (f.name) { form.name = f.name; changed = true }
    if (f.category && categories.includes(f.category)) { form.category = f.category; changed = true }
    if (f.color) { form.color = f.color; changed = true }
    if (f.size) { form.size = f.size; changed = true }
    if (f.style_no) { form.style_no = f.style_no; changed = true }
    if (f.barcode) { form.barcode = f.barcode; changed = true }

    if (changed) {
      const summary = [f.name, f.category, f.color, f.size, f.style_no, f.barcode].filter(Boolean).join(' / ')
      recognizeTip.value = `已识别并自动填充：${summary}`
      uni.showToast({ title: '已自动填充', icon: 'success' })
    } else {
      recognizeTip.value = '未识别到有效信息，请重拍更清晰的照片'
      uni.showToast({ title: recognizeTip.value, icon: 'none' })
    }
  } catch (err) {
    recognizeErr.value = true
    recognizeTip.value = err.message || '识别失败'
    uni.showToast({ title: err.message || '识别失败', icon: 'none' })
  } finally {
    recognizing.value = false
  }
}

function chooseAndUpload() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['camera', 'album'],
    success: (res) => {
      const filePath = res.tempFilePaths && res.tempFilePaths[0]
      if (!filePath) return
      uploading.value = true
      uni.uploadFile({
        url: getApiBase() + '/uploads/product-image',
        filePath,
        name: 'file',
        header: { Authorization: `Bearer ${getToken()}` },
        success: (uploadRes) => {
          let data = {}
          try {
            data = JSON.parse(uploadRes.data || '{}')
          } catch {
            data = {}
          }
          if (uploadRes.statusCode === 401) {
            clearAuth()
            uni.reLaunch({ url: '/pages/login/login' })
            return
          }
          if (uploadRes.statusCode >= 200 && uploadRes.statusCode < 300 && data.url) {
            form.image_url = data.url
            uni.showToast({ title: '图片已上传，记得保存', icon: 'none' })
          } else {
            uni.showToast({ title: data.error || '上传失败', icon: 'none' })
          }
        },
        fail: (err) => {
          uni.showToast({ title: (err && err.errMsg) || '上传失败', icon: 'none' })
        },
        complete: () => {
          uploading.value = false
        }
      })
    },
    fail: (err) => {
      if (err && err.errMsg && err.errMsg.includes('cancel')) return
      uni.showToast({ title: '选择图片失败', icon: 'none' })
    }
  })
}

async function save() {
  if (!form.name.trim()) {
    uni.showToast({ title: '商品名称不能为空', icon: 'none' })
    return
  }
  saving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      category: form.category,
      color: form.color.trim(),
      size: form.size.trim(),
      style_no: form.style_no.trim(),
      image_url: form.image_url.trim(),
      price: Number(form.price) || 0,
      min_stock: Math.max(0, Math.floor(Number(form.min_stock) || 0)),
      barcode: form.barcode.trim()
    }
    if (isEdit.value) {
      await updateProduct(productId.value, payload)
    } else {
      payload.init_stock = Math.max(0, Math.floor(Number(form.init_stock) || 0))
      await createProduct(payload)
    }
    uni.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 500)
  } catch (err) {
    uni.showToast({ title: err.message || '保存失败', icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.recognize-box {
  margin-bottom: 24rpx;
  padding: 20rpx;
  border: 1rpx solid #eef0f4;
  border-radius: 16rpx;
  background: #fafbfc;
}

.recognize-box .section-title {
  margin-bottom: 16rpx;
}

.mode-tag {
  font-weight: 400;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20rpx;
}

.picker-value {
  height: 80rpx;
  line-height: 80rpx;
  padding: 0 24rpx;
  border: 1rpx solid #e5e8ef;
  border-radius: 16rpx;
  font-size: 28rpx;
  background: #fafbfc;
}

.image-actions {
  display: flex;
  gap: 12rpx;
  margin-bottom: 12rpx;
}

.image-url-input {
  margin-top: 0;
}

.image-hint {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
  color: #8a8f99;
  line-height: 1.6;
}

.image-preview {
  margin-bottom: 24rpx;
}

.preview-thumb {
  width: 180rpx;
  height: 180rpx;
  border-radius: 16rpx;
  background: #f0f2f7;
}
</style>
