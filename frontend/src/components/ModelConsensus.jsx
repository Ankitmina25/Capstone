// components/ModelConsensus.jsx
// Displays live predictions across all 5 trained classifiers and lets the user switch SHAP explanations.

import { Layers, Loader2 } from 'lucide-react'

const TIER_STYLES = {
  low:      { bar: 'bg-emerald-500', badge: 'badge-low' },
  moderate: { bar: 'bg-amber-500',   badge: 'badge-moderate' },
  high:     { bar: 'bg-rose-500',    badge: 'badge-high' },
}

export default function ModelConsensus({
  consensus = [],
  summary,
  activeModel,
  onSelectModel,
  switchingModel,
}) {
  if (!consensus?.length) return null

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-500/15 border border-teal-100 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Multi-Model Ensemble Consensus
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary?.agreement_label || 'Cross-classifier agreement'} (Avg score: {summary?.average_probability ?? '—'}%)
            </p>
          </div>
        </div>

        {onSelectModel && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 no-print">
            Click any model to inspect its SHAP attribution
          </span>
        )}
      </div>

      <div className="space-y-2.5">
        {consensus.map(item => {
          const style = TIER_STYLES[item.risk_category] || TIER_STYLES.low
          const isActive = item.model === activeModel
          const isBusy = switchingModel === item.model

          return (
            <button
              key={item.model}
              type="button"
              disabled={!onSelectModel || Boolean(switchingModel)}
              onClick={() => onSelectModel && !isActive && onSelectModel(item.model)}
              className={`w-full text-left rounded-xl border p-3 transition-all ${
                isActive
                  ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-500/15 ring-1 ring-teal-500/30'
                  : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              } ${onSelectModel ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{item.model}</span>
                  {isActive && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider bg-teal-600 text-white px-2 py-0.5 rounded-full">
                      Active SHAP
                    </span>
                  )}
                  {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 dark:text-teal-400" />}
                </div>

                <div className="flex items-center gap-2.5">
                  <span className={style.badge}>{item.risk_label}</span>
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-white w-14 text-right">
                    {item.probability}%
                  </span>
                </div>
              </div>

              <div className="h-2 bg-slate-200/70 dark:bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
                  style={{ width: `${Math.min(100, Math.max(2, item.probability))}%` }}
                />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
