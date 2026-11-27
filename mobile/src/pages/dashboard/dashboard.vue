<template>
  <view class="page">
    <view class="hello">
      <view class="hello-name">{{ user.name || '仓管员' }}</view>
      <view class="muted">{{ roleText }}</view>
    </view>

    <view class="stat-grid">
      <view class="stat-card">
        <view class="stat-label">SKU 数量</view>
        <view class="stat-value">{{ data.skuCount }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">库存总量</view>
        <view class="stat-value">{{ data.totalStock }}</view>
      </view>
      <view class="stat-card in">
        <view class="stat-label">今日入库</view>
        <view class="stat-value">+{{ data.todayIn }}</view>
      </view>
      <view class="stat-card out">
        <view class="stat-label">今日出库</view>
        <view class="stat-value">-{{ data.todayOut }}</view>
      </view>
    </view>

    <button class="btn btn-primary btn-block action-btn" @click="goStock">📷 拍照入库 / 出库</button>

    <view class="card">
      <view class="section-title">⚠️ 库存预警（≤ 警戒线）</view>
      <view v-if="!data.lowStock.length" class="empty">暂无库存告警 🎉</view>
      <view v-for="p in data.lowStock" :key="p.id" class="list-row">
        <view class="low-main">
          <image
            v-if="p.image_url"
            :src="resolveImage(p.image_url)"
            mode="aspectFill"
            class="low-thumb"
          />
          <view v-else class="low-thumb low-thumb-empty">👕</view>
          <view>
            <view>{{ p.name }} <text class="muted">{{ p.color }} {{ p.size }}</text></view>
            <view class="muted">{{ p.barcode }}</view>
          </view>
        </view>
        <text class="badge badge-warn">剩 {{ p.stock_qty }} / 警戒 {{ p.min_stock }}</text>
      </view>
    </view>

    <view class="card">
      <view class="section-title">🕒 最近流水</view>
      <view v-if="!data.recent.length" class="empty">暂无流水</view>
      <view v-for="r in data.recent" :key="r.id" class="list-row">
        <view>
          <view>
            {{ r.product_name || '-' }}
            <text :class="['badge', r.type === 'in' ? 'badge-in' : 'badge-out']">{{ r.type === 'in' ? '入库' : '出库' }}</text>
          </view>
          <view class="muted">{{ fmtTime(r.created_at) }} · {{ r.operator }}</view>
        </view>
        <text class="qty" :class="r.type === 'in' ? 'qty-in' : 'qty-out'">
          {{ r.type === 'in' ? '+' : '-' }}{{ r.quantity }}
        </text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { dashboard, getUser, isLoggedIn, resolveImage } from '../../common/api'

const user = ref(getUser() || {})
const data = ref({
  skuCount: 0,
  totalStock: 0,
  todayIn: 0,
  todayOut: 0,
  lowStock: [],
  recent: []
})

const roleText = computed(() => (user.value.role === 'admin' ? '管理员' : '仓管员'))

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/login' })
    return
  }
  load()
})

onPullDownRefresh(async () => {
  await load()
  uni.stopPullDownRefresh()
})

async function load() {
  try {
    data.value = await dashboard()
  } catch (err) {
    uni.showToast({ title: err.message || '加载失败', icon: 'none' })
  }
}

function fmtTime(ts) {
  if (!ts) return '-'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function goStock() {
  uni.switchTab({ url: '/pages/stock/stock' })
}
</script>

<style scoped>
.hello {
  padding: 4rpx 4rpx 24rpx;
}

.hello-name {
  font-size: 40rpx;
  font-weight: 700;
  margin-bottom: 6rpx;
}

.action-btn {
  margin-bottom: 24rpx;
}

.low-main {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
}

.low-thumb {
  width: 80rpx;
  height: 80rpx;
  border-radius: 12rpx;
  flex-shrink: 0;
  background: #f0f2f7;
}

.low-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36rpx;
}

.qty {
  font-size: 32rpx;
  font-weight: 700;
  white-space: nowrap;
}

.qty-in {
  color: #30a46c;
}

.qty-out {
  color: #e5484d;
}
</style>
