// components/WhatIfSimulator.jsx
// Interactive counterfactual simulator: adjust clinical markers to test how risk changes in real time.

import { useEffect, useState } from 'react'
import { SlidersHorizontal, RotateCcw, ArrowDownRight, ArrowUpRight, Loader2 } from 'lucide-react'
import { predictDiabetes } from '../services/api'

const SLIDER_FIELDS = [
  { key: 'glucose',       label: 'Plasma Glucose', unit: 'mg/dL', min: 50,  max: 260, step: 1 },
  { key: 'bmi',           label: 'BMI',            unit: 'kg/m²', min: 15,  max: 60,  step: 0.5 },
  { key: 'bloodPressure', label: 'Diastolic BP',   unit: 'mm Hg', min: 40,  max: 140, step: 1 },
  { key: 'insulin',       label: 'Serum Insulin',  unit: 'μU/mL', min: 0,   max: 500, step: 5 },
  { key: 'age',           label: 'Age',            unit: 'yrs',   min: 18,  max: 90,  step: 1 },
]

export default function WhatIfSimulator({ baseInputs, baseResult, activeModel }) {
  const [simInputs, setSimInputs] = useState(baseInputs)
  const [simResult, setSimResult] = useState(baseResult)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setSimInputs(baseInputs)
    setSimResult(baseResult)
    setError('')
  }, [baseInputs, baseResult])

  const hasChanges = SLIDER_FIELDS.some(
    ({ key }) => Number(simInputs?.[key]) !== Number(baseInputs?.[key])
  )

  useEffect(() => {
    if (!simInputs || !hasChanges) {
      setSimResult(baseResult)
      return
    }

    const timer = setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const res = await predictDiabetes(simInputs, {
          model: activeModel || 'XGBoost',
          save: false,
        })
        setSimResult(res)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }, 250)

    return () => clearTimeout(timer)
  }, [simInputs, activeModel, hasChanges, baseResult])

  if (!baseInputs || !baseResult) return null

  const baseProb = baseResult.probability
  const simProb = simResult?.probability ?? baseProb
  const delta = +(simProb - baseProb).toFixed(2)

  const badgeClass = {
    low:      'badge-low',
    moderate: 'badge-moderate',
    high:     'badge-high',
  }

  return (
    <div className="card space-y-5 no-print">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-100 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 flex items-center justify-center">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              What-If Risk Simulator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust modifiable parameters to preview counterfactual risk reduction (not saved to history).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSimInputs(baseInputs)}
          disabled={!hasChanges}
          className="btn-secondary text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Baseline
        </button>
      </div>

      {/* Live Comparison Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl p-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Baseline Risk
          </p>
          <div className="flex items-center gap-2 mt-1">
            <span className="font-mono text-xl font-bold text-slate-800 dark:text-slate-100">{baseProb}%</span>
            <span className={badgeClass[baseResult.risk_category] || 'badge-low'}>
              {baseResult.risk_label}
            </span>
          </div>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Simulated Risk
          </p>
          <div className="flex items-center gap-2 mt-1">
            <span className="font-mono text-xl font-bold text-slate-900 dark:text-white">
              {loading ? <Loader2 className="w-5 h-5 animate-spin inline text-indigo-600 dark:text-indigo-400" /> : `${simProb}%`}
            </span>
            {simResult && (
              <span className={badgeClass[simResult.risk_category] || 'badge-low'}>
                {simResult.risk_label}
              </span>
            )}
          </div>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Risk Change (Delta)
          </p>
          <div className="flex items-center gap-1.5 mt-1 font-mono text-xl font-bold">
            {delta < 0 ? (
              <span className="text-emerald-600 inline-flex items-center gap-1">
                <ArrowDownRight className="w-5 h-5" />
                {delta}%
              </span>
            ) : delta > 0 ? (
              <span className="text-rose-600 inline-flex items-center gap-1">
                <ArrowUpRight className="w-5 h-5" />
                +{delta}%
              </span>
            ) : (
              <span className="text-slate-400">0.0%</span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {/* Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
        {SLIDER_FIELDS.map(({ key, label, unit, min, max, step }) => {
          const val = Number(simInputs?.[key] ?? min)
          const orig = Number(baseInputs?.[key] ?? min)
          const changed = val !== orig

          return (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={`sim-${key}`} className="font-semibold text-slate-700 dark:text-slate-200">
                  {label}
                </label>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {val} <span className="text-slate-400 font-normal">{unit}</span>
                  {changed && (
                    <span className="ml-1.5 text-[11px] text-indigo-600 dark:text-indigo-400">
                      (was {orig})
                    </span>
                  )}
                </span>
              </div>
              <input
                id={`sim-${key}`}
                type="range"
                min={min}
                max={max}
                step={step}
                value={Math.min(max, Math.max(min, val))}
                onChange={e =>
                  setSimInputs(prev => ({ ...prev, [key]: Number(e.target.value) }))
                }
                className="w-full accent-teal-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>{min}</span>
                <span>{max}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
