// services/api.js
// Centralised Axios instance for all backend API calls.

import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_URL || ''
export const TOKEN_STORAGE_KEY = 'glucosense_token'

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,   // 30s — SHAP computation can be slow on first call
})

// ── Request Interceptor ───────────────────────────────────────────────────────
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// ── Response Interceptor ──────────────────────────────────────────────────────
// Unwrap data and normalise errors so callers always get { data } or throw Error.
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const status = error.response?.status
    const url = error.config?.url || ''
    if (status === 401 && !url.includes('/api/auth/login') && !url.includes('/api/auth/google')) {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      window.dispatchEvent(new CustomEvent('glucosense:unauthorized'))
    }
    const message =
      error.response?.data?.error ||
      error.response?.data?.message ||
      error.message ||
      'Network error. Please try again.'
    return Promise.reject(new Error(message))
  }
)

// ── Auth API Methods ──────────────────────────────────────────────────────────

export const getAuthConfig = () =>
  api.get('/api/auth/config')

export const getCurrentUser = () =>
  api.get('/api/auth/me')

export const requestRegisterOtp = (payload) =>
  api.post('/api/auth/register/request-otp', payload)

export const verifyRegisterOtp = (payload) =>
  api.post('/api/auth/register/verify-otp', payload)

export const loginUser = (payload) =>
  api.post('/api/auth/login', payload)

export const loginWithGoogle = (idToken) =>
  api.post('/api/auth/google', { id_token: idToken })

export const verifyGoogleOtp = (payload) =>
  api.post('/api/auth/google/verify-otp', payload)

export const resendGoogleOtp = (email) =>
  api.post('/api/auth/google/resend-otp', { email })

export const requestForgotPasswordOtp = (payload) =>
  api.post('/api/auth/forgot-password/request-otp', payload)

export const resetPasswordWithOtp = (payload) =>
  api.post('/api/auth/forgot-password/reset', payload)

export const requestDeleteAccountOtp = () =>
  api.post('/api/auth/delete-account/request-otp')

export const confirmDeleteAccount = (otp) =>
  api.post('/api/auth/delete-account/confirm', { otp })

// ── Admin API Methods ─────────────────────────────────────────────────────────

export const getAdminOverview = () =>
  api.get('/api/admin/overview')

export const getAdminUsers = (params = {}) => {
  const query = new URLSearchParams()
  if (typeof params === 'string') {
    if (params) query.set('role', params)
  } else {
    if (params.role) query.set('role', params.role)
    if (params.status) query.set('status', params.status)
    if (params.search) query.set('search', params.search)
  }
  const qs = query.toString()
  return api.get(qs ? `/api/admin/users?${qs}` : '/api/admin/users')
}

export const toggleAdminUserStatus = (userId, isActive) =>
  api.patch(`/api/admin/users/${userId}/status`, { is_active: isActive })

export const updateAdminUserRole = (userId, role) =>
  api.patch(`/api/admin/users/${userId}/role`, { role })

export const deleteAdminUser = (userId) =>
  api.delete(`/api/admin/users/${userId}`)

export const getAdminHighRisk = (limit = 25) =>
  api.get(`/api/admin/high-risk?limit=${limit}`)

export const getAdminTrends = (days = 14) =>
  api.get(`/api/admin/trends?days=${days}`)

export const getAdminOtpLogs = (limit = 50) =>
  api.get(`/api/admin/otp-logs?limit=${limit}`)

export const getAdminSystemHealth = () =>
  api.get('/api/admin/system-health')

export const trainCustomModelCsv = (file, targetColumn = 'Outcome', testSize = 0.2) => {
  const form = new FormData()
  form.append('file', file)
  form.append('target_column', targetColumn)
  form.append('test_size', String(testSize))
  return api.post('/api/admin/models/train-custom', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  })
}

export const predictWithCustomModel = (features) =>
  api.post('/api/predict/custom', { features })

// ── ML & Prediction API Methods ───────────────────────────────────────────────

/** Submit health parameters and get a diabetes risk prediction. */
export const predictDiabetes = (formData, options = {}) =>
  api.post('/api/predict', {
    ...formData,
    ...(options.model ? { model: options.model } : {}),
    ...(options.save !== undefined ? { save: options.save } : {}),
  })

/** Upload a CSV file of patients for batch screening (Admin). */
export const predictBatchCSV = (file, model = 'XGBoost') => {
  const form = new FormData()
  form.append('file', file)
  form.append('model', model)
  return api.post('/api/predict/batch', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  })
}

/** Fetch paginated prediction history. */
export const getPredictionHistory = (page = 1, limit = 10, userId = '') => {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (userId) params.set('user_id', String(userId))
  return api.get(`/api/history?${params.toString()}`)
}

/** Fetch aggregate history analytics. */
export const getHistoryStats = (userId = '') =>
  api.get(userId ? `/api/history/stats?user_id=${encodeURIComponent(userId)}` : '/api/history/stats')

/** Download prediction history CSV via authenticated request. */
export const downloadHistoryCsv = async (userId = '') => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  const urlPath = userId
    ? `${BASE_URL}/api/history/export?user_id=${encodeURIComponent(userId)}`
    : `${BASE_URL}/api/history/export`
  const response = await axios.get(urlPath, {
    responseType: 'blob',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'diabetes_prediction_history.csv'
  link.click()
  URL.revokeObjectURL(url)
}

/** Fetch a single history record by ID. */
export const getHistoryRecord = (id) =>
  api.get(`/api/history/${id}`)

/** Delete a single history record. */
export const deleteHistoryRecord = (id) =>
  api.delete(`/api/history/${id}`)

/** Clear all prediction history (Admin). */
export const clearAllHistory = () =>
  api.delete('/api/history')

/** Fetch evaluation metrics for all trained models. */
export const getModelMetrics = () =>
  api.get('/api/models')

/** Fetch global feature importance from tree models. */
export const getGlobalFeatureImportance = () =>
  api.get('/api/models/feature-importance')

/** Fetch metadata for optional custom-trained model (returns null if not trained). */
export const getCustomModelInfo = () =>
  api.get('/api/models/custom')

/** Check backend health. */
export const checkHealth = () =>
  api.get('/api/health')
