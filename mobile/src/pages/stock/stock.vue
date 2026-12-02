<template>
  <view class="page">
    <view class="card quick-head">
      <view class="quick-title">📤 快速出库</view>
      <view class="muted">拍照识别、扫码或搜索商品，确认数量后立即出库。入库请到「商品」页使用拍照入库。</view>
    </view>
    <StockFlow mode="out" />
  </view>
</template>

<script setup>
import { onShow } from '@dcloudio/uni-app'
import StockFlow from '../../components/stock-flow/stock-flow.vue'
import { isLoggedIn } from '../../common/api'

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/login' })
  }
})
</script>

<style scoped>
.quick-title {
  font-size: 34rpx;
  font-weight: 700;
  margin-bottom: 8rpx;
}
</style>
