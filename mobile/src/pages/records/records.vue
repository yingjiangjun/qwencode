<template>
  <view class="page">
    <view class="filter-bar">
      <picker mode="selector" :range="typeLabels" :value="typeIndex" @change="onTypeChange">
        <view class="picker-value">{{ typeLabels[typeIndex] }}</view>
      </picker>
      <picker mode="date" :value="date" @change="onDateChange">
        <view class="picker-value">{{ date || '选择日期' }}</view>
      </picker>
    </view>

    <view class="filter-bar">
      <input
        v-model="keyword"
        class="input filter-input"
        placeholder="条码 / 商品 / 操作人"
        confirm-type="search"
        @confirm="search"
      />
      <button class="btn btn-primary filter-btn" @click="search">筛选</button>
      <button class="btn btn-outline filter-btn" @click="reset">重置</button>
    </view>

    <view v-if="!list.length && !loading" class="empty">没有匹配的流水</view>

    <view v-for="r in list" :key="r.id" class="card record-card">
      <view class="record-head">
        <text :class="['badge', r.type === 'in' ? 'badge-in' : 'badge-out']">
          {{ r.type === 'in' ? '入库' : '出库' }}
        </text>
        <text class="record-qty" :class="r.type === 'in' ? 'qty-in' : 'qty-out'">
          {{ r.type === 'in' ? '+' : '-' }}{{ r.quantity }}
        </text>
      </view>
      <view class="record-name">{{ r.product_name || '-' }}</view>
      <view class="muted">{{ r.barcode }}</view>
      <view class="record-meta">
        <text>库存 {{ r.before_qty }} → {{ r.after_qty }}</text>
        <text>操作人 {{ r.operator }}</text>
      </view>
      <view class="record-foot">
        <text class="muted">{{ fmtTime(r.created_at) }}</text>
        <text class="muted">{{ r.note || '' }}</text>
      </view>
    </view>

    <view v-if="loading" class="empty">加载中…</view>
    <view v-else-if="list.length && !hasMore" class="empty">共 {{ total }} 条</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onReachBottom } from '@dcloudio/uni-app'
import { records, isLoggedIn } from '../../common/api'

const typeLabels = ['全部类型', '入库', '出库']
const typeValues = ['', 'in', 'out']
const typeIndex = ref(0)
const date = ref('')
const keyword = ref('')
const list = ref([])
const page = ref(1)
const pageSize = 10
const total = ref(0)
const loading = ref(false)
const hasMore = ref(true)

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

function onTypeChange(e) {
  typeIndex.value = Number(e.detail.value)
  search()
}

function onDateChange(e) {
  date.value = e.detail.value
  search()
}

function search() {
  load(true)
}

function reset() {
  typeIndex.value = 0
  date.value = ''
  keyword.value = ''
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
    const data = await records({
      type: typeValues[typeIndex.value],
      date: date.value,
      keyword: keyword.value.trim(),
      page: page.value,
      pageSize
    })
    list.value = reset ? data.list : list.value.concat(data.list)
    total.value = data.total
    hasMore.value = list.value.length < data.total
    if (hasMore.value) page.value += 1
  } catch (err) {
    uni.showToast({ title: err.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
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
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 20rpx;
}

.picker-value {
  height: 80rpx;
  line-height: 80rpx;
  padding: 0 22rpx;
  border: 1rpx solid #e5e8ef;
  border-radius: 16rpx;
  font-size: 26rpx;
  background: #fff;
  min-width: 180rpx;
  text-align: center;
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

.record-card {
  padding: 24rpx;
}

.record-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.record-qty {
  font-size: 34rpx;
  font-weight: 700;
}

.qty-in {
  color: #30a46c;
}

.qty-out {
  color: #e5484d;
}

.record-name {
  font-size: 30rpx;
  font-weight: 600;
  margin-bottom: 4rpx;
}

.record-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 16rpx;
  font-size: 24rpx;
  color: #6b7280;
}

.record-foot {
  display: flex;
  justify-content: space-between;
  margin-top: 10rpx;
  gap: 16rpx;
}
</style>
