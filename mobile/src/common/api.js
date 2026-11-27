import { getApiBase } from './config'

export function getToken() {
  return uni.getStorageSync('wms_token') || ''
}

export function getUser() {
  return uni.getStorageSync('wms_user') || null
}

export function setAuth(token, user) {
  uni.setStorageSync('wms_token', token)
  uni.setStorageSync('wms_user', user)
}

export function clearAuth() {
  uni.removeStorageSync('wms_token')
  uni.removeStorageSync('wms_user')
}

export function isLoggedIn() {
  return !!getToken()
}

export function resolveImage(url) {
  if (!url) return ''
  if (/^https?:\/\//i.test(url)) return url
  const path = url.startsWith('/') ? url : `/${url}`
  const base = getApiBase()
  if (/^https?:\/\//i.test(base)) {
    return base.replace(/\/api\/?$/, '') + path
  }
  return path
}

export function qs(params = {}) {
  const parts = []
  Object.keys(params).forEach((key) => {
    const value = params[key]
    if (value !== '' && value !== null && value !== undefined) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    }
  })
  return parts.join('&')
}

export function request(path, { method = 'GET', data, auth = true } = {}) {
  return new Promise((resolve, reject) => {
    const token = getToken()
    uni.request({
      url: getApiBase() + path,
      method,
      data,
      header: {
        'Content-Type': 'application/json',
        ...(auth && token ? { Authorization: `Bearer ${token}` } : {})
      },
      success: (res) => {
        if (res.statusCode === 401) {
          clearAuth()
          uni.reLaunch({ url: '/pages/login/login' })
          reject(new Error('登录已过期，请重新登录'))
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else {
          const message = (res.data && res.data.error) || `请求失败 (${res.statusCode})`
          reject(new Error(message))
        }
      },
      fail: (err) => {
        const message = (err && err.errMsg) || '网络请求失败'
        reject(new Error(`${message}｜${getApiBase()}${path}`))
      }
    })
  })
}

export function login(username, password) {
  return request('/auth/login', {
    method: 'POST',
    auth: false,
    data: { username, password }
  })
}

export function wechatLogin(code) {
  return request('/auth/wechat-login', {
    method: 'POST',
    auth: false,
    data: { code }
  })
}

export function me() {
  return request('/auth/me')
}

export function dashboard() {
  return request('/dashboard')
}

export function products(params = {}) {
  return request(`/products?${qs(params)}`)
}

export function productByBarcode(barcode) {
  return request(`/products/barcode/${encodeURIComponent(barcode)}`)
}

export function createProduct(data) {
  return request('/products', { method: 'POST', data })
}

export function updateProduct(id, data) {
  return request(`/products/${id}`, { method: 'PUT', data })
}

export function deleteProduct(id) {
  return request(`/products/${id}`, { method: 'DELETE' })
}

export function stock(type, data) {
  return request(`/stock/${type}`, { method: 'POST', data })
}

export function records(params = {}) {
  return request(`/records?${qs(params)}`)
}

// 智谱 GLM-4 视觉识别：images 为 base64（或 dataURL）字符串数组
// 返回 { fields: { name, category, color, size, style_no, barcode }, matched, model, raw }
export function recognizeImages(images) {
  return request('/recognize', {
    method: 'POST',
    data: { images }
  })
}

// 把本地图片临时路径（uni.chooseImage 的 tempFilePaths）转成纯 base64 字符串
export function fileToBase64(filePath) {
  return new Promise((resolve, reject) => {
    // #ifdef H5
    // H5 下 tempFilePaths 是 blob: URL，用 XHR 读成 Blob 再转 base64
    const xhr = new XMLHttpRequest()
    xhr.open('GET', filePath, true)
    xhr.responseType = 'blob'
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error('读取图片失败'))
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        const dataUrl = String(reader.result || '')
        resolve(dataUrl.split(',')[1] || '')
      }
      reader.onerror = () => reject(new Error('读取图片失败'))
      reader.readAsDataURL(xhr.response)
    }
    xhr.onerror = () => reject(new Error('读取图片失败'))
    xhr.send()
    // #endif
    // #ifndef H5
    uni.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: (res) => resolve(res.data || ''),
      fail: () => reject(new Error('读取图片失败'))
    })
    // #endif
  })
}
