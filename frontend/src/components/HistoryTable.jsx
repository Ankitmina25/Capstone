// components/HistoryTable.jsx
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FolderOpen, Trash2, ChevronLeft, ChevronRight, AlertCircle, Eye } from 'lucide-react'
import { getPredictionHistory, deleteHistoryRecord } from '../services/api'

export default function HistoryTable({ onDataChange }) {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  function fetchData(p = page) {
    setLoading(true)
    getPredictionHistory(p, 10)
      .then(setData)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchData(page) }, [page])

  async function handleDelete(id) {
    if (!window.confirm('Delete this prediction record?')) return
    try {
      await deleteHistoryRecord(id)
      fetchData(page)
      if (onDataChange) onDataChange()
    } catch (e) {
      alert('Delete failed: ' + e.message)
    }
  }

  if (loading && !data) return <Skeleton />
  if (error) {
    return (
      <div className="flex items-start gap-2.5 p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-700">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{error}</span>
      </div>
    )
  }

  const { predictions = [], total = 0, pages = 1 } = data || {}

  if (predictions.length === 0) {
    return (
      <div className="text-center py-16">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <FolderOpen className="w-6 h-6" />
        </div>
        <p className="font-semibold text-slate-700">No prediction records yet</p>
        <p className="text-sm text-slate-500 mt-1 mb-5">
          Run your first risk assessment to see saved records here.
        </p>
        <Link to="/" className="btn-primary text-xs sm:text-sm inline-flex">
          Start Risk Assessment
        </Link>
      </div>
    )
  }

  const badgeClass = {
    low:      'badge-low',
    moderate: 'badge-moderate',
    high:     'badge-high',
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {total} Total Record{total === 1 ? '' : 's'}
        </p>
        <p className="text-xs text-slate-400">
          Page {page} of {pages}
        </p>
      </div>

      <div className="overflow-x-auto -mx-6 px-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
              <th className="py-3 pr-3 font-semibold">ID</th>
              <th className="py-3 pr-3 font-semibold">Timestamp</th>
              <th className="py-3 pr-3 font-semibold">Age</th>
              <th className="py-3 pr-3 font-semibold">Glucose</th>
              <th className="py-3 pr-3 font-semibold">BMI</th>
              <th className="py-3 pr-3 font-semibold">Risk Tier</th>
              <th className="py-3 pr-3 font-semibold">Probability</th>
              <th className="py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {predictions.map(pred => (
              <tr key={pred.id} className="hover:bg-slate-50/80 transition-colors">
                <td className="py-3.5 pr-3 text-slate-400 font-mono text-xs">#{pred.id}</td>
                <td className="py-3.5 pr-3 text-slate-600 text-xs whitespace-nowrap">
                  {new Date(pred.timestamp).toLocaleString()}
                </td>
                <td className="py-3.5 pr-3 font-mono text-slate-800">{pred.inputs.age}</td>
                <td className="py-3.5 pr-3 font-mono text-slate-800">{pred.inputs.glucose}</td>
                <td className="py-3.5 pr-3 font-mono text-slate-800">{pred.inputs.bmi}</td>
                <td className="py-3.5 pr-3">
                  <span className={badgeClass[pred.risk_category] || 'badge-low'}>
                    {pred.risk_label}
                  </span>
                </td>
                <td className="py-3.5 pr-3 font-mono font-semibold text-slate-900">
                  {pred.probability}%
                </td>
                <td className="py-3.5 text-right whitespace-nowrap space-x-1">
                  <button
                    onClick={() => navigate(`/result/${pred.id}`)}
                    title="View full SHAP report"
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 px-2.5 py-1 rounded-lg bg-teal-50/70 hover:bg-teal-100 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Report
                  </button>
                  <button
                    onClick={() => handleDelete(pred.id)}
                    title="Delete record"
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600 px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-3 border-t border-slate-100">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="btn-secondary text-xs inline-flex items-center gap-1 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>
          <span className="text-xs font-medium text-slate-600 px-2">
            Page {page} of {pages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(pages, p + 1))}
            disabled={page === pages}
            className="btn-secondary text-xs inline-flex items-center gap-1 disabled:opacity-40"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-3">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="h-10 bg-slate-100 rounded-xl" />
      ))}
    </div>
  )
}
