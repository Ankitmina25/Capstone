// services/api.js
// Centralised Axios instance for all backend API calls.

import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_URL || ''

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,   // 30s — SHAP computation can be slow on first call
})

// ── Response Interceptor ──────────────────────────────────────────────────────
// Unwrap data and normalise errors so callers always get { data } or throw Error.
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message =
      error.response?.data?.error ||
      error.response?.data?.message ||
      error.message ||
      'Network error. Please try again.'
    return Promise.reject(new Error(message))
  }
)

// ── API Methods ───────────────────────────────────────────────────────────────

/** Submit health parameters and get a diabetes risk prediction. */
export const predictDiabetes = (formData, options = {}) =>
  api.post('/api/predict', {
    ...formData,
    ...(options.model ? { model: options.model } : {}),
    ...(options.save !== undefined ? { save: options.save } : {}),
  })

/** Upload a CSV file of patients for batch screening. */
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
export const getPredictionHistory = (page = 1, limit = 10) =>
  api.get(`/api/history?page=${page}&limit=${limit}`)

/** Fetch aggregate history analytics. */
export const getHistoryStats = () =>
  api.get('/api/history/stats')

/** URL for downloading full prediction history as CSV. */
export const getHistoryExportUrl = () =>
  `${BASE_URL}/api/history/export`

/** Fetch a single history record by ID. */
export const getHistoryRecord = (id) =>
  api.get(`/api/history/${id}`)

/** Delete a single history record. */
export const deleteHistoryRecord = (id) =>
  api.delete(`/api/history/${id}`)

/** Clear all prediction history. */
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

