<template>
  <view class="login-page">
    <view class="login-card">
      <view class="logo">👕</view>
      <view class="title">服装仓库管理</view>
      <view class="sub">WMS · 库存 · 拍照出入库</view>

      <view class="field">
        <text class="label">账号</text>
        <input v-model="username" class="input" placeholder="请输入用户名" confirm-type="next" />
      </view>
      <view class="field">
        <text class="label">密码</text>
        <input v-model="password" class="input" password placeholder="请输入密码" confirm-type="done" @confirm="doLogin" />
      </view>

      <button class="btn btn-primary btn-block login-btn" :disabled="loading" @click="doLogin">
        {{ loading ? '登录中…' : '登 录' }}
      </button>

      <!-- #ifdef MP-WEIXIN -->
      <view class="divider">
        <view class="divider-line"></view>
        <text>或</text>
        <view class="divider-line"></view>
      </view>
      <button class="btn btn-wechat btn-block" :disabled="wechatLoading" @click="doWechatLogin">
        {{ wechatLoading ? '微信登录中…' : '微信一键登录' }}
      </button>
      <!-- #endif -->

      <view class="api-current">当前 API：{{ apiBase }}</view>

      <view class="server-toggle" @click="showServer = !showServer">
        服务器设置 {{ showServer ? '▲' : '▼' }}
      </view>
      <view class="server-toggle" @click="checkNetwork">网络诊断</view>
      <view v-if="showServer" class="field server-field">
        <text class="label">API 地址</text>
        <input v-model="apiBase" class="input" placeholder="http://192.168.1.10:3000/api" @blur="saveApiBase" />
        <text class="hint">H5 默认走 /api 代理；小程序默认使用 https://qingdunmier.online/api，本地调试可改成电脑局域网 IP（真机不能填 127.0.0.1）。</text>
      </view>

      <view class="tip">默认账号：admin / 123456（管理员）{{ '\n' }}staff / 123456（仓管员）</view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { login, wechatLogin, me, setAuth, clearAuth, getToken } from '../../common/api'
import { getApiBase, setApiBase, getDefaultApiBase } from '../../common/config'

const username = ref('')
const password = ref('')
const loading = ref(false)
const wechatLoading = ref(false)
const showServer = ref(false)
// #ifndef H5
showServer.value = true
// #endif
const apiBase = ref(getApiBase() || getDefaultApiBase())

onShow(async () => {
  if (!getToken()) return
  try {
    const data = await me()
    setAuth(getToken(), data.user)
    uni.switchTab({ url: '/pages/dashboard/dashboard' })
  } catch {
    clearAuth()
  }
})

function saveApiBase() {
  setApiBase(apiBase.value)
}

function checkNetwork() {
  saveApiBase()
  const url = getApiBase() + '/health'
  uni.request({
    url,
    method: 'GET',
    success: (res) => {
      uni.showModal({
        title: '网络诊断',
        content: `URL：${url}\nHTTP：${res.statusCode}\n${typeof res.data === 'string' ? res.data : JSON.stringify(res.data)}`,
        showCancel: false
      })
    },
    fail: (err) => {
      uni.showModal({
        title: '网络诊断失败',
        content: `URL：${url}\n${(err && err.errMsg) || 'request:fail'}`,
        showCancel: false
      })
    }
  })
}

async function doLogin() {
  const name = username.value.trim()
  if (!name || !password.value) {
    uni.showToast({ title: '请输入账号和密码', icon: 'none' })
    return
  }
  saveApiBase()
  loading.value = true
  try {
    const data = await login(name, password.value)
    setAuth(data.token, data.user)
    uni.showToast({ title: `欢迎，${data.user.name}`, icon: 'none' })
    setTimeout(() => {
      uni.switchTab({ url: '/pages/dashboard/dashboard' })
    }, 250)
  } catch (err) {
    uni.showToast({ title: err.message || '登录失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function doWechatLogin() {
  saveApiBase()
  // #ifdef MP-WEIXIN
  uni.login({
    provider: 'weixin',
    success: async (res) => {
      if (!res.code) {
        uni.showToast({ title: '未获取到微信登录 code', icon: 'none' })
        return
      }
      wechatLoading.value = true
      try {
        const data = await wechatLogin(res.code)
        setAuth(data.token, data.user)
        uni.showToast({ title: `欢迎，${data.user.name}`, icon: 'none' })
        setTimeout(() => {
          uni.switchTab({ url: '/pages/dashboard/dashboard' })
        }, 250)
      } catch (err) {
        uni.showModal({
          title: '微信登录失败',
          content: `${err.message || '未知错误'}\n\n如果是网络波动，点“重试”会重新获取微信 code 再登录。`,
          confirmText: '重试',
          cancelText: '取消',
          success: (res) => {
            if (res.confirm) doWechatLogin()
          }
        })
      } finally {
        wechatLoading.value = false
      }
    },
    fail: () => {
      uni.showToast({ title: '微信登录失败', icon: 'none' })
    }
  })
  // #endif
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  background: linear-gradient(160deg, #3b5bfd 0%, #6a8bff 55%, #9db4ff 100%);
}

.login-card {
  width: 100%;
  max-width: 680rpx;
  background: #fff;
  border-radius: 32rpx;
  padding: 56rpx 40rpx 40rpx;
  box-shadow: 0 24rpx 80rpx rgba(20, 30, 80, 0.25);
}

.logo {
  text-align: center;
  font-size: 88rpx;
  margin-bottom: 16rpx;
}

.title {
  text-align: center;
  font-size: 40rpx;
  font-weight: 700;
  margin-bottom: 8rpx;
}

.sub {
  text-align: center;
  color: #6b7280;
  font-size: 24rpx;
  margin-bottom: 40rpx;
}

.login-btn {
  margin-top: 8rpx;
}

.btn-wechat {
  background: #07c160;
  color: #fff;
  margin-top: 8rpx;
}

.api-current {
  margin-top: 20rpx;
  text-align: center;
  font-size: 22rpx;
  color: #8a8f99;
  word-break: break-all;
}

.divider {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin: 24rpx 0 8rpx;
  color: #8a8f99;
  font-size: 22rpx;
}

.divider-line {
  flex: 1;
  height: 1rpx;
  background: #e5e8ef;
}

.server-toggle {
  margin-top: 28rpx;
  text-align: center;
  font-size: 24rpx;
  color: #3b5bfd;
}

.server-field {
  margin-top: 20rpx;
}

.hint {
  display: block;
  margin-top: 10rpx;
  font-size: 22rpx;
  color: #8a8f99;
  line-height: 1.6;
}

.tip {
  margin-top: 28rpx;
  text-align: center;
  font-size: 22rpx;
  color: #6b7280;
  line-height: 1.8;
}
</style>
