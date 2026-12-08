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

// 五个分类的库存统计：{ stats: [{ category, skuCount, stockQty }], total }
export function categoryStats() {
  return request('/products/category-stats')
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

const RECOGNIZE_TIMEOUT_MS = 45000

// 拍照识别：photos 为 image.js 中 choosePhoto() 返回的压缩图片对象。
// labelIndex 指出哪一张是标签特写，服务器会先只识别标签，命中库存则立即返回。
// onProgress(stage, percent)：stage 为 'upload' 或 'recognize'。
// 返回 { fields: { name, category, color, size, style_no, barcode }, matched, raw }
export function recognizePhotos(photos, { labelIndex = -1, onProgress } = {}) {
  const list = (photos || []).filter((p) => p && (p.blob || p.path))
  if (!list.length) return Promise.reject(new Error('请先拍照'))
  // #ifdef H5
  return uploadPhotosH5(list, labelIndex, onProgress)
  // #endif
  // #ifndef H5
  return uploadPhotosNative(list, labelIndex, onProgress)
  // #endif
}

// #ifdef H5
function uploadPhotosH5(photos, labelIndex, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    photos.forEach((photo, index) => {
      if (photo.blob) form.append('images', photo.blob, `photo-${index + 1}.jpg`)
    })
    if (labelIndex >= 0) form.append('label_index', String(labelIndex))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', getApiBase() + '/recognize')
    const token = getToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.timeout = RECOGNIZE_TIMEOUT_MS
    if (typeof onProgress === 'function' && xhr.upload) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          onProgress('upload', Math.min(99, Math.round((e.loaded / e.total) * 100)))
        }
      }
      xhr.upload.onload = () => onProgress('recognize', 100)
    }
    xhr.onload = () => {
      let data = {}
      try {
        data = JSON.parse(xhr.responseText || '{}')
      } catch {
        data = {}
      }
      if (xhr.status === 401) {
        clearAuth()
        uni.reLaunch({ url: '/pages/login/login' })
        reject(new Error('登录已过期，请重新登录'))
        return
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data)
      } else {
        reject(new Error(data.error || `识别失败 (${xhr.status})`))
      }
    }
    xhr.onerror = () => reject(new Error('网络请求失败'))
    xhr.ontimeout = () => reject(new Error('识别超时，请重试'))
    xhr.send(form)
  })
}
// #endif

// #ifndef H5
// 小程序 uploadFile 一次只能传一个文件：首张走文件上传，其余压缩图以 base64 放在 formData.images 中
async function uploadPhotosNative(photos, labelIndex, onProgress) {
  const [primary, ...rest] = photos
  const formData = {}
  if (labelIndex >= 0) formData.label_index = String(labelIndex)
  if (rest.length) {
    const bases = []
    for (const photo of rest) {
      try {
        const base64 = photo.base64 || (await fileToBase64(photo.path))
        if (base64) bases.push(base64)
      } catch {
        // 单张附加图读取失败不影响主图识别
      }
    }
    if (bases.length) formData.images = JSON.stringify(bases)
  }
  return new Promise((resolve, reject) => {
    const task = uni.uploadFile({
      url: getApiBase() + '/recognize',
      filePath: primary.path,
      name: 'images',
      header: { Authorization: `Bearer ${getToken()}` },
      formData,
      timeout: RECOGNIZE_TIMEOUT_MS,
      success: (res) => {
        let data = {}
        try {
          data = JSON.parse(res.data || '{}')
        } catch {
          data = {}
        }
        if (res.statusCode === 401) {
          clearAuth()
          uni.reLaunch({ url: '/pages/login/login' })
          reject(new Error('登录已过期，请重新登录'))
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data)
        } else {
          reject(new Error(data.error || `识别失败 (${res.statusCode})`))
        }
      },
      fail: (err) => reject(new Error((err && err.errMsg) || '上传识别失败'))
    })
    if (task && typeof task.onProgressUpdate === 'function' && typeof onProgress === 'function') {
      task.onProgressUpdate((res) => {
        const pct = Math.round(Number(res.progress) || 0)
        onProgress(pct >= 100 ? 'recognize' : 'upload', Math.min(99, pct))
      })
    }
  })
}
// #endif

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
