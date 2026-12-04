// pages/HistoryPage.jsx
import { useCallback, useEffect, useState } from 'react'
import { Activity, Download, Droplets, ShieldAlert, Users } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import HistoryTable from '../components/HistoryTable'
import { getHistoryExportUrl, getHistoryStats } from '../services/api'

export default function HistoryPage() {
  const [stats, setStats] = useState(null)

  const loadStats = useCallback(() => {
    getHistoryStats()
      .then(setStats)
      .catch(() => setStats(null))
  }, [])

  useEffect(() => {
    loadStats()
  }, [loadStats])

  const distData = stats
    ? [
        { name: 'Low Risk',      count: stats.distribution.low,      color: '#10b981' },
        { name: 'Moderate Risk', count: stats.distribution.moderate, color: '#f59e0b' },
        { name: 'High Risk',     count: stats.distribution.high,     color: '#f43f5e' },
      ]
    : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Prediction History &amp; Analytics
          </h1>
          <p className="text-slate-600 text-sm mt-1">
            Audit log of past diabetes risk assessments with SHAP drill-down and CSV export.
          </p>
        </div>

        <a
          href={getHistoryExportUrl()}
          download="diabetes_prediction_history.csv"
          className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
        >
          <Download className="w-4 h-4 text-teal-600" />
          Export CSV
        </a>
      </div>

      {/* Summary Analytics */}
      {stats && stats.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard
              icon={Users}
              label="Total Screenings"
              value={stats.total}
              accent="bg-teal-50 text-teal-700 border-teal-100"
            />
            <StatCard
              icon={ShieldAlert}
              label="High Risk Cases"
              value={stats.distribution.high}
              sub={`${((stats.distribution.high / stats.total) * 100).toFixed(0)}% of total`}
              accent="bg-rose-50 text-rose-700 border-rose-100"
            />
            <StatCard
              icon={Activity}
              label="Avg Risk Score"
              value={`${stats.avg_probability}%`}
              accent="bg-amber-50 text-amber-700 border-amber-100"
            />
            <StatCard
              icon={Droplets}
              label="Avg Glucose"
              value={`${stats.avg_glucose}`}
              sub="mg/dL"
              accent="bg-blue-50 text-blue-700 border-blue-100"
            />
          </div>

          <div className="lg:col-span-5 card py-4 px-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Risk Tier Distribution
            </p>
            <ResponsiveContainer width="100%" height={115}>
              <BarChart data={distData} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 75 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} width={72} />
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
        <HistoryTable onDataChange={loadStats} />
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
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-400">{sub}</p>}
      </div>
    </div>
  )
}
