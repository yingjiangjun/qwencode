// 拍照 / 选图 + 压缩：识别照片先压缩再上传，减少流量与服务器负担。
// - H5：用 canvas 缩放并转 JPEG（uni.compressImage 在 H5 不可用）
// - App / 小程序：用 uni.compressImage 按最长边缩放、质量 60

const DEFAULT_MAX_EDGE = 1280 // 默认压缩后最长边（px）
const H5_QUALITY = 0.68 // H5 canvas JPEG 质量

// 按用途区分尺寸：全图只需判断款式/颜色，标签特写需要更清晰以读取条码
export const PHOTO_MAX_EDGE = { full: 960, label: 1280 }

/**
 * 拍照或从相册选择一张图片，并完成压缩。
 * @param {{sourceType?: string[], maxEdge?: number}} options
 * @returns {Promise<{path:string, preview:string, blob:File|null, width:number, height:number, size:number}>}
 */
export function choosePhoto({ sourceType = ['camera', 'album'], maxEdge = DEFAULT_MAX_EDGE } = {}) {
  return new Promise((resolve, reject) => {
    uni.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType,
      success: async (res) => {
        const filePath = res.tempFilePaths && res.tempFilePaths[0]
        if (!filePath) {
          reject(new Error('未获取到照片'))
          return
        }
        try {
          resolve(await compressPhoto(filePath, { maxEdge }))
        } catch (err) {
          reject(new Error(err.message || '图片压缩失败'))
        }
      },
      fail: (err) => {
        const message = (err && err.errMsg) || ''
        if (message.includes('cancel')) {
          const canceled = new Error('已取消')
          canceled.canceled = true
          reject(canceled)
          return
        }
        reject(new Error('拍照失败，请检查相机权限'))
      }
    })
  })
}

/**
 * 压缩指定图片路径，返回可直接用于展示和上传的图片对象。
 */
export async function compressPhoto(filePath, { maxEdge = DEFAULT_MAX_EDGE } = {}) {
  // #ifdef H5
  return compressH5(filePath, maxEdge)
  // #endif
  // #ifndef H5
  return compressNative(filePath, maxEdge)
  // #endif
}

// 计算等比缩放后的尺寸，最长边不超过 maxEdge；原本更小则保持原尺寸
function fitWithin(width, height, maxEdge = DEFAULT_MAX_EDGE) {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (!w || !h) return { width: maxEdge, height: maxEdge }
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  }
}

// #ifdef H5
function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('读取图片失败'))
    img.src = src
  })
}

async function compressH5(filePath, maxEdge) {
  try {
    const img = await loadImageElement(filePath)
    const { width, height } = fitWithin(img.naturalWidth || img.width, img.naturalHeight || img.height, maxEdge)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    // 透明 PNG 转 JPEG 会变黑，先铺白底
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', H5_QUALITY))
    if (!blob) throw new Error('图片压缩失败')
    const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' })
    return {
      path: filePath,
      preview: URL.createObjectURL(file),
      blob: file,
      width,
      height,
      size: file.size
    }
  } catch (err) {
    // 压缩失败时退回原图，避免阻断识别流程
    return originalH5(filePath)
  } finally {
    // 释放原图 blob URL 的引用交给浏览器回收，展示用 preview
  }
}

async function originalH5(filePath) {
  const blob = await (await fetch(filePath)).blob()
  const type = blob.type || 'image/jpeg'
  const file = new File([blob], `photo-${Date.now()}.jpg`, { type })
  return {
    path: filePath,
    preview: URL.createObjectURL(file),
    blob: file,
    width: 0,
    height: 0,
    size: file.size
  }
}
// #endif

// #ifndef H5
function getImageInfo(src) {
  return new Promise((resolve) => {
    uni.getImageInfo({
      src,
      success: (res) => resolve(res),
      fail: () => resolve(null)
    })
  })
}

function getFileSize(filePath) {
  return new Promise((resolve) => {
    if (typeof uni.getFileInfo !== 'function') {
      resolve(0)
      return
    }
    uni.getFileInfo({
      filePath,
      success: (res) => resolve(res.size || 0),
      fail: () => resolve(0)
    })
  })
}

async function compressNative(filePath, maxEdge) {
  const info = await getImageInfo(filePath)
  const target = info ? fitWithin(info.width, info.height, maxEdge) : null
  const compressedPath = await new Promise((resolve) => {
    const options = {
      src: filePath,
      quality: 60,
      success: (res) => resolve(res.tempFilePath || filePath),
      fail: () => resolve(filePath)
    }
    if (target) {
      // App 用 width/height，微信小程序用 compressedWidth/compressedHeight，两端都传，平台会忽略不支持的字段
      options.width = target.width
      options.height = target.height
      options.compressedWidth = target.width
      options.compressedHeight = target.height
    }
    uni.compressImage(options)
  })
  const size = await getFileSize(compressedPath)
  return {
    path: compressedPath,
    preview: compressedPath,
    blob: null,
    width: target ? target.width : 0,
    height: target ? target.height : 0,
    size
  }
}
// #endif

// 人类可读的文件大小，用于提示压缩结果
export function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n <= 0) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`
  return `${(n / 1024 / 1024).toFixed(1)}MB`
}
