// components/RiskResult.jsx
import { AlertTriangle, CheckCircle2, ShieldAlert, Cpu } from 'lucide-react'

export default function RiskResult({ result }) {
  const { probability, risk_label, risk_category, recommendation, model_used } = result

  const categoryStyles = {
    low: {
      bg: 'bg-gradient-to-br from-emerald-50/90 to-teal-50/40 dark:from-emerald-950/60 dark:to-teal-950/30',
      border: 'border-emerald-200 dark:border-emerald-800/70',
      badge: 'badge-low',
      iconBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      Icon: CheckCircle2,
      arc: '#059669',
    },
    moderate: {
      bg: 'bg-gradient-to-br from-amber-50/90 to-orange-50/40 dark:from-amber-950/50 dark:to-orange-950/30',
      border: 'border-amber-200 dark:border-amber-800/70',
      badge: 'badge-moderate',
      iconBg: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
      Icon: AlertTriangle,
      arc: '#d97706',
    },
    high: {
      bg: 'bg-gradient-to-br from-rose-50/90 to-red-50/40 dark:from-rose-950/50 dark:to-red-950/30',
      border: 'border-rose-200 dark:border-rose-800/70',
      badge: 'badge-high',
      iconBg: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      Icon: ShieldAlert,
      arc: '#e11d48',
    },
  }

  const style = categoryStyles[risk_category] || categoryStyles.low
  const { Icon } = style

  return (
    <div className={`${style.bg} border ${style.border} rounded-2xl p-6 sm:p-7`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl ${style.iconBg} flex items-center justify-center`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Clinical Risk Summary
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Assessment Outcome</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className={style.badge}>{risk_label}</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1 rounded-full">
              <Cpu className="w-3.5 h-3.5 text-slate-400" />
              {model_used}
            </span>
          </div>
        </div>

        <ProbabilityGauge value={probability} colour={style.arc} />
      </div>

      {/* Recommendation */}
      <div className="mt-6 p-4 bg-white/90 dark:bg-slate-900/80 rounded-xl border border-slate-200/70 dark:border-slate-800 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
          Actionable Guidance
        </p>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{recommendation}</p>
      </div>
    </div>
  )
}

function ProbabilityGauge({ value, colour }) {
  const r = 42
  const cx = 56
  const cy = 56
  const circumference = 2 * Math.PI * r
  const offset = circumference - (value / 100) * circumference

  return (
    <div className="flex flex-col items-center bg-white/80 dark:bg-slate-900/80 rounded-2xl px-4 py-3 border border-slate-200/70 dark:border-slate-800 self-start sm:self-auto">
      <svg width="112" height="112" viewBox="0 0 112 112">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeWidth="9" />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={colour}
          strokeWidth="9"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dashoffset 0.8s ease' }}
        />
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fontSize="18"
          fontWeight="700"
          className="font-mono"
          fill={colour}
        >
          {value}%
        </text>
      </svg>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 -mt-1">
        Risk Score
      </p>
    </div>
  )
}
