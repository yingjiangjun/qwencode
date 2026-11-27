<template>
  <view class="page">
    <view class="filter-bar">
      <input
        v-model="keyword"
        class="input filter-input"
        placeholder="搜索：条码 / 名称 / 款号 / 颜色"
        confirm-type="search"
        @confirm="search"
      />
      <button class="btn btn-primary filter-btn" @click="search">搜索</button>
      <button class="btn btn-outline filter-btn" @click="goEdit()">＋</button>
    </view>

    <view v-if="!list.length && !loading" class="empty">没有匹配的商品</view>

    <view v-for="p in list" :key="p.id" class="card product-card">
      <view class="product-main">
        <image
          v-if="p.image_url"
          :src="resolveImage(p.image_url)"
          mode="aspectFill"
          class="product-thumb"
        />
        <view v-else class="product-thumb product-thumb-empty">👕</view>
        <view class="product-info">
          <view class="product-head">
            <view class="product-name">{{ p.name }}</view>
            <text :class="['badge', p.stock_qty <= p.min_stock ? 'badge-warn' : 'badge-in']">
              库存 {{ p.stock_qty }}
            </text>
          </view>
          <view class="muted">{{ p.barcode }}</view>
          <view class="product-meta">
            <text>{{ p.category }}</text>
            <text>{{ p.color || '-' }} / {{ p.size || '-' }}</text>
            <text>款号 {{ p.style_no || '-' }}</text>
          </view>
          <view class="product-foot">
            <text class="price">¥{{ fmtPrice(p.price) }}</text>
            <view class="product-actions">
              <button class="btn btn-outline btn-sm" @click="goEdit(p)">编辑</button>
              <button class="btn btn-danger btn-sm" @click="remove(p)">删除</button>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view v-if="loading" class="empty">加载中…</view>
    <view v-else-if="list.length && !hasMore" class="empty">共 {{ total }} 条</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onReachBottom } from '@dcloudio/uni-app'
import { products, deleteProduct, isLoggedIn, resolveImage } from '../../common/api'

const keyword = ref('')
const list = ref([])
const page = ref(1)
const pageSize = 10
const total = ref(0)
const loading = ref(false)
const hasMore = ref(true)
const loaded = ref(false)

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/login' })
    return
  }
  load(true)
})

onReachBottom(() => {
  if (hasMore.value && !loading.value) load(false)
})

function search() {
  load(true)
}

async function load(reset) {
  if (loading.value) return
  loading.value = true
  if (reset) {
    page.value = 1
    list.value = []
    hasMore.value = true
  }
  try {
    const data = await products({
      keyword: keyword.value.trim(),
      page: page.value,
      pageSize
    })
    list.value = reset ? data.list : list.value.concat(data.list)
    total.value = data.total
    hasMore.value = list.value.length < data.total
    if (hasMore.value) page.value += 1
    loaded.value = true
  } catch (err) {
    uni.showToast({ title: err.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function fmtPrice(value) {
  return Number(value || 0).toFixed(2)
}

function goEdit(p) {
  const query = p ? `?barcode=${encodeURIComponent(p.barcode)}` : ''
  uni.navigateTo({ url: `/pages/product-edit/product-edit${query}` })
}

function remove(p) {
  uni.showModal({
    title: '删除商品',
    content: `确认删除「${p.name}」？`,
    success: async (res) => {
      if (!res.confirm) return
      try {
        await deleteProduct(p.id)
        uni.showToast({ title: '已删除', icon: 'success' })
        load(true)
      } catch (err) {
        uni.showToast({ title: err.message || '删除失败', icon: 'none' })
      }
    }
  })
}
</script>

<style scoped>
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 24rpx;
}

.filter-input {
  flex: 1;
}

.filter-btn {
  flex-shrink: 0;
  height: 80rpx;
  padding: 0 22rpx;
  font-size: 26rpx;
}

.product-card {
  padding: 24rpx;
}

.product-main {
  display: flex;
  gap: 20rpx;
}

.product-thumb {
  width: 160rpx;
  height: 160rpx;
  border-radius: 16rpx;
  flex-shrink: 0;
  background: #f0f2f7;
}

.product-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 56rpx;
}

.product-info {
  flex: 1;
  min-width: 0;
}

.product-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 6rpx;
}

.product-name {
  font-size: 30rpx;
  font-weight: 600;
}

.product-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx 24rpx;
  margin-top: 14rpx;
  font-size: 24rpx;
  color: #6b7280;
}

.product-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 20rpx;
}

.price {
  font-size: 32rpx;
  font-weight: 700;
  color: #3b5bfd;
}

.product-actions {
  display: flex;
  gap: 12rpx;
}
</style>
