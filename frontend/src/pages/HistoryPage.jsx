// pages/HistoryPage.jsx
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Activity, Download, Droplets, ShieldAlert, Trash2, Users, X } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import HistoryTable from '../components/HistoryTable'
import { clearAllHistory, downloadHistoryCsv, getHistoryStats } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

export default function HistoryPage() {
  const { isAdmin } = useAuth()
  const { isDark } = useTheme()
  const [searchParams, setSearchParams] = useSearchParams()
  const userId = searchParams.get('user_id') || ''
  const [stats, setStats] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const loadStats = useCallback(() => {
    getHistoryStats(userId)
      .then(setStats)
      .catch(() => setStats(null))
  }, [userId])

  useEffect(() => {
    loadStats()
  }, [loadStats, refreshTick])

  const distData = stats
    ? [
        { name: 'Low Risk',      count: stats.distribution.low,      color: '#10b981' },
        { name: 'Moderate Risk', count: stats.distribution.moderate, color: '#f59e0b' },
        { name: 'High Risk',     count: stats.distribution.high,     color: '#f43f5e' },
      ]
    : []

  async function handleExport() {
    setExporting(true)
    try {
      await downloadHistoryCsv(userId)
    } catch (err) {
      alert('Export failed: ' + err.message)
    } finally {
      setExporting(false)
    }
  }

  async function handleClearAll() {
    if (!window.confirm('Are you sure you want to permanently delete ALL prediction history records? This cannot be undone.')) {
      return
    }
    setClearing(true)
    try {
      await clearAllHistory()
      setRefreshTick((t) => t + 1)
    } catch (err) {
      alert('Clear failed: ' + err.message)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {isAdmin ? 'All Patients History & Analytics' : 'My Prediction History & Analytics'}
          </h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
            {isAdmin
              ? 'Audit log of all patient diabetes risk assessments with SHAP drill-down and CSV export.'
              : 'Your personal diabetes risk assessments with SHAP drill-down and CSV export.'}
          </p>
          {isAdmin && userId && (
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
              <span>Filtered by User #{userId}</span>
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="hover:text-indigo-900 dark:hover:text-white"
                title="Clear user filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-teal-600" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          {isAdmin && !userId && stats?.total > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              disabled={clearing}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-300 dark:border-rose-500/30 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              {clearing ? 'Clearing...' : 'Clear All'}
            </button>
          )}
        </div>
      </div>

      {/* Summary Analytics */}
      {stats && stats.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard
              icon={Users}
              label="Total Screenings"
              value={stats.total}
              accent="bg-teal-50 text-teal-700 border-teal-100 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30"
            />
            <StatCard
              icon={ShieldAlert}
              label="High Risk Cases"
              value={stats.distribution.high}
              sub={`${((stats.distribution.high / stats.total) * 100).toFixed(0)}% of total`}
              accent="bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30"
            />
            <StatCard
              icon={Activity}
              label="Avg Risk Score"
              value={`${stats.avg_probability}%`}
              accent="bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
            />
            <StatCard
              icon={Droplets}
              label="Avg Glucose"
              value={`${stats.avg_glucose}`}
              sub="mg/dL"
              accent="bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30"
            />
          </div>

          <div className="lg:col-span-5 card py-4 px-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Risk Tier Distribution
            </p>
            <ResponsiveContainer width="100%" height={115}>
              <BarChart data={distData} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 75 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#334155' }} width={72} />
                <Tooltip />
                <Bar dataKey="count" radius={[0, 5, 5, 0]}>
                  {distData.map((d, i) => (
                    <Cell key={i} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card">
        <HistoryTable userId={userId} refreshKey={refreshTick} onDataChange={loadStats} />
      </div>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="card p-4 flex flex-col justify-between">
      <div className={`w-8 h-8 rounded-lg border flex items-center justify-center mb-2.5 ${accent}`}>
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
        <p className="text-xl font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-400">{sub}</p>}
      </div>
    </div>
  )
}
