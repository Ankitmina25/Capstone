// pages/BatchPage.jsx
// Bulk CSV patient screening with summary distribution and downloadable predictions CSV.

import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  UploadCloud,
} from 'lucide-react'
import { predictBatchCSV } from '../services/api'

const SAMPLE_CSV = `Pregnancies,Glucose,BloodPressure,SkinThickness,Insulin,BMI,DiabetesPedigreeFunction,Age
6,148,72,35,0,33.6,0.627,50
1,85,66,29,0,26.6,0.351,31
8,183,64,0,0,23.3,0.672,32
1,89,66,23,94,28.1,0.167,21
0,137,40,35,168,43.1,2.288,33
5,116,74,0,0,25.6,0.201,30`

const MODELS = ['XGBoost', 'RandomForest', 'LogisticRegression', 'SVM', 'KNN']

export default function BatchPage() {
  const [file, setFile] = useState(null)
  const [model, setModel] = useState('XGBoost')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [batchResult, setBatchResult] = useState(null)

  function downloadSampleCsv() {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'sample_patients_screening.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  function downloadResultsCsv() {
    if (!batchResult?.results?.length) return
    const headers = [
      'Row', 'Age', 'Glucose', 'BloodPressure', 'BMI',
      'Probability (%)', 'Risk Label', 'Prediction', 'Top SHAP Drivers',
    ]
    const lines = [headers.join(',')]
    for (const r of batchResult.results) {
      lines.push([
        r.row,
        r.inputs.age,
        r.inputs.glucose,
        r.inputs.bloodPressure,
        r.inputs.bmi,
        r.probability,
        `"${r.risk_label}"`,
        r.prediction,
        `"${(r.top_drivers || []).join('; ')}"`,
      ].join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `batch_screening_${batchResult.model_used}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!file) {
      setError('Please select a CSV file first.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await predictBatchCSV(file, model)
      setBatchResult(res)
    } catch (err) {
      setError(err.message)
      setBatchResult(null)
    } finally {
      setLoading(false)
    }
  }

  const badgeClass = {
    low:      'badge-low',
    moderate: 'badge-moderate',
    high:     'badge-high',
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Batch Patient Screening
          </h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
            Upload a CSV of patient records (up to 500 rows) to run bulk ML inference + top SHAP risk drivers.
          </p>
        </div>

        <button
          type="button"
          onClick={downloadSampleCsv}
          className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
        >
          <Download className="w-4 h-4 text-teal-600" />
          Download Sample CSV
        </button>
      </div>

      {/* Upload Form */}
      <form onSubmit={handleSubmit} className="card space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="md:col-span-2">
            <label htmlFor="csvFile" className="label">
              Patient CSV File
            </label>
            <label
              htmlFor="csvFile"
              className="flex items-center gap-3 w-full bg-slate-50 hover:bg-white dark:bg-slate-800/80 dark:hover:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 rounded-xl px-4 py-4 cursor-pointer transition-colors"
            >
              <UploadCloud className="w-6 h-6 text-teal-600 dark:text-teal-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {file ? file.name : 'Choose a CSV file (Pima or camelCase columns)'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Required: Pregnancies, Glucose, BloodPressure, BMI, DiabetesPedigreeFunction, Age
                </p>
              </div>
              <input
                id="csvFile"
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={e => {
                  setFile(e.target.files?.[0] || null)
                  setError('')
                }}
              />
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="batchModel" className="label">
                Classifier
              </label>
              <select
                id="batchModel"
                value={model}
                onChange={e => setModel(e.target.value)}
                className="input-field text-sm font-medium"
              >
                {MODELS.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={loading || !file}
              className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Screening...
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" />
                  Run Batch Screening
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {/* Results */}
      {batchResult && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <SummaryTile label="Processed" value={`${batchResult.processed_count}/${batchResult.total_rows}`} />
            <SummaryTile label="Avg Risk" value={`${batchResult.summary.average_probability}%`} />
            <SummaryTile label="Low Risk" value={batchResult.summary.distribution.low} tone="text-emerald-700" />
            <SummaryTile label="Moderate Risk" value={batchResult.summary.distribution.moderate} tone="text-amber-700" />
            <SummaryTile label="High Risk" value={batchResult.summary.distribution.high} tone="text-rose-700" />
          </div>

          {batchResult.error_count > 0 && (
            <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {batchResult.error_count} row(s) were skipped due to missing or out-of-range values.
              </span>
            </div>
          )}

          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-600" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">
                  Batch Screening Results ({batchResult.model_used})
                </h2>
              </div>

              <button
                type="button"
                onClick={downloadResultsCsv}
                className="btn-secondary text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                Export Results CSV
              </button>
            </div>

            <div className="overflow-x-auto -mx-6 px-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-3 font-semibold">Row</th>
                    <th className="py-3 pr-3 font-semibold">Age</th>
                    <th className="py-3 pr-3 font-semibold">Glucose</th>
                    <th className="py-3 pr-3 font-semibold">BMI</th>
                    <th className="py-3 pr-3 font-semibold">Risk Tier</th>
                    <th className="py-3 pr-3 font-semibold">Probability</th>
                    <th className="py-3 font-semibold">Top SHAP Drivers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {batchResult.results.map(r => (
                    <tr key={r.row} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                      <td className="py-3 pr-3 font-mono text-xs text-slate-400">#{r.row}</td>
                      <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{r.inputs.age}</td>
                      <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{r.inputs.glucose}</td>
                      <td className="py-3 pr-3 font-mono text-slate-800 dark:text-slate-200">{r.inputs.bmi}</td>
                      <td className="py-3 pr-3">
                        <span className={badgeClass[r.risk_category] || 'badge-low'}>
                          {r.risk_label}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                        {r.probability}%
                      </td>
                      <td className="py-3 text-xs text-slate-600 dark:text-slate-400">
                        {r.top_drivers?.length ? r.top_drivers.join(', ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SummaryTile({ label, value, tone = 'text-slate-900 dark:text-white' }) {
  return (
    <div className="card p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`text-xl font-extrabold font-mono mt-1 ${tone}`}>{value}</p>
    </div>
  )
}
