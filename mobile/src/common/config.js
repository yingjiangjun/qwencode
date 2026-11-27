let DEFAULT_API_BASE = 'https://qingdunmier.online/api'

// #ifdef H5
DEFAULT_API_BASE = '/api'
// #endif

// 已接入智谱 GLM-4 视觉识别（/api/recognize），关闭 Mock
export const VISION_MOCK = false

export function getDefaultApiBase() {
  return DEFAULT_API_BASE
}

export function getApiBase() {
  return uni.getStorageSync('wms_api_base') || DEFAULT_API_BASE
}

export function setApiBase(base) {
  const value = String(base || '').trim()
  if (value) {
    uni.setStorageSync('wms_api_base', value)
  } else {
    uni.removeStorageSync('wms_api_base')
  }
}
