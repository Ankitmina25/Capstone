// components/ModelComparison.jsx
import { useState, useEffect } from 'react'
import { Award, AlertTriangle } from 'lucide-react'
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { getModelMetrics } from '../services/api'
import { useTheme } from '../context/ThemeContext'

const METRIC_LABELS = {
  accuracy:   'Accuracy',
  precision:  'Precision',
  recall:     'Recall',
  f1_score:   'F1-Score',
  roc_auc:    'Test ROC-AUC',
  cv_roc_auc: '10-Fold CV AUC',
}

const MODEL_COLORS = {
  LogisticRegression: '#3b82f6',
  RandomForest:       '#10b981',
  XGBoost:            '#f59e0b',
  SVM:                '#8b5cf6',
  KNN:                '#ef4444',
}

export default function ModelComparison() {
  const { isDark } = useTheme()
  const [metrics, setMetrics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getModelMetrics()
      .then(setMetrics)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <Skeleton />
  if (error) return <ErrorBox message={error} />
  if (!metrics) return null

  const models = Object.keys(metrics)
  const metricKeys = Object.keys(METRIC_LABELS)

  const bestPerMetric = {}
  metricKeys.forEach(m => {
    bestPerMetric[m] = models.reduce(
      (best, name) => ((metrics[name][m] || 0) > (metrics[best][m] || 0) ? name : best),
      models[0]
    )
  })

  const radarData = metricKeys.map(key => {
    const entry = { metric: METRIC_LABELS[key] }
    models.forEach(name => {
      entry[name] = +(((metrics[name][key] || 0) * 100).toFixed(1))
    })
    return entry
  })

  return (
    <div className="space-y-8">
      <div className="overflow-x-auto -mx-6 px-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="text-left py-3 pr-4 font-semibold">Classifier</th>
              {metricKeys.map(k => (
                <th key={k} className="text-center py-3 px-2 font-semibold">
                  {METRIC_LABELS[k]}
                </th>
              ))}
              <th className="text-left py-3 pl-3 font-semibold">Tuned Hyperparameters</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {models.map(name => (
              <tr key={name} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                <td className="py-3.5 pr-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: MODEL_COLORS[name] }}
                    />
                    <span className="font-semibold text-slate-900 dark:text-white">{name}</span>
                    {name === 'XGBoost' && (
                      <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30 px-2 py-0.5 rounded-full">
                        Primary
                      </span>
                    )}
                  </div>
                </td>
                {metricKeys.map(k => {
                  const val = metrics[name][k]
                  const isBest = bestPerMetric[k] === name
                  return (
                    <td
                      key={k}
                      className={`text-center py-3.5 px-2 font-mono ${
                        isBest ? 'font-bold text-teal-700 dark:text-teal-400' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {val !== undefined ? `${(val * 100).toFixed(1)}%` : '—'}
                        {isBest && <Award className="w-3.5 h-3.5 text-amber-500" />}
                      </span>
                    </td>
                  )
                })}
                <td className="py-3.5 pl-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {metrics[name].best_params
                    ? Object.entries(metrics[name].best_params)
                        .map(([pk, pv]) => `${pk}=${pv}`)
                        .join(', ')
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-400 mt-3">
          Highlighted values indicate best-in-class score across Stratified 10-Fold Cross-Validation.
        </p>
      </div>

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
        <h4 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 mb-4">
          Multi-Metric Radar Profile
        </h4>
        <ResponsiveContainer width="100%" height={340}>
          <RadarChart data={radarData}>
            <PolarGrid stroke={isDark ? '#334155' : '#e2e8f0'} />
            <PolarAngleAxis dataKey="metric" tick={{ fontSize: 12, fill: isDark ? '#cbd5e1' : '#334155' }} />
            <PolarRadiusAxis angle={90} domain={[50, 100]} tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} />
            {models.map(name => (
              <Radar
                key={name}
                name={name}
                dataKey={name}
                stroke={MODEL_COLORS[name]}
                fill={MODEL_COLORS[name]}
                fillOpacity={0.08}
                strokeWidth={2}
              />
            ))}
            <Tooltip formatter={v => `${v}%`} />
            <Legend />
          </RadarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-3">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl" />
      ))}
    </div>
  )
}

function ErrorBox({ message }) {
  return (
    <div className="flex items-start gap-2.5 p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <div>
        <strong>Models not ready:</strong> {message}
        <code className="mt-1.5 block text-xs bg-amber-100/80 px-2.5 py-1.5 rounded-lg font-mono">
          cd backend &amp;&amp; python ml/train.py
        </code>
      </div>
    </div>
  )
}
