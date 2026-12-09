// pages/ResultPage.jsx
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, History, Info, Loader2, Printer, TrendingUp } from 'lucide-react'
import RiskResult from '../components/RiskResult'
import ShapChart from '../components/ShapChart'
import ModelConsensus from '../components/ModelConsensus'
import WhatIfSimulator from '../components/WhatIfSimulator'
import { getHistoryRecord, predictDiabetes } from '../services/api'

function deriveTopFactors(shapValues) {
  if (!shapValues) return []
  return Object.entries(shapValues)
    .filter(([, v]) => v > 0)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 3)
    .map(([k]) => k)
}

function buildFallbackRecommendation(topFactors, category) {
  const factors = topFactors.length ? topFactors.join(', ') : 'your overall health profile'
  if (category === 'high') {
    return `High diabetes risk detected. Key contributing factors: ${factors}. Please consult a healthcare professional as soon as possible for a formal evaluation and HbA1c test.`
  }
  if (category === 'moderate') {
    return `Moderate diabetes risk detected. Main factors: ${factors}. Consider scheduling a check-up with your doctor, reviewing your diet and physical activity levels.`
  }
  return 'Low diabetes risk. Keep maintaining a healthy lifestyle — balanced diet, regular exercise, and routine health check-ups are your best prevention strategy.'
}

export default function ResultPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { id } = useParams()

  const [result, setResult] = useState(location.state?.result || null)
  const [inputs, setInputs] = useState(location.state?.inputs || null)
  const [loadingRecord, setLoadingRecord] = useState(Boolean(id && !location.state?.result))
  const [recordError, setRecordError] = useState('')
  const [switchingModel, setSwitchingModel] = useState('')

  useEffect(() => {
    if (location.state?.result) {
      setResult(location.state.result)
      setInputs(location.state.inputs || null)
      setLoadingRecord(false)
      return
    }
    if (!id) return

    let active = true
    setLoadingRecord(true)
    setRecordError('')

    getHistoryRecord(id)
      .then(async record => {
        if (!active) return
        const recInputs = record.inputs
        const topFactors = deriveTopFactors(record.shap_values)
        const baseResult = {
          prediction: record.prediction,
          probability: record.probability,
          risk_label: record.risk_label,
          risk_category: record.risk_category,
          shap_values: record.shap_values,
          top_factors: topFactors,
          recommendation: buildFallbackRecommendation(topFactors, record.risk_category),
          model_used: 'XGBoost',
          record_id: record.id,
          timestamp: record.timestamp,
        }
        setInputs(recInputs)
        setResult(baseResult)

        // Enrich historical report with live 5-model consensus without saving a duplicate row
        try {
          const live = await predictDiabetes(recInputs, { model: 'XGBoost', save: false })
          if (active) {
            setResult(prev => ({
              ...prev,
              model_consensus: live.model_consensus,
              consensus_summary: live.consensus_summary,
            }))
          }
        } catch {
          // Historical report still renders cleanly even if live enrichment fails
        }
      })
      .catch(err => {
        if (active) setRecordError(err.message)
      })
      .finally(() => {
        if (active) setLoadingRecord(false)
      })

    return () => { active = false }
  }, [id, location.state])

  async function handleSelectModel(modelName) {
    if (!inputs) return
    setSwitchingModel(modelName)
    try {
      const updated = await predictDiabetes(inputs, { model: modelName, save: false })
      setResult(prev => ({
        ...updated,
        record_id: prev?.record_id,
        timestamp: prev?.timestamp,
      }))
    } catch (err) {
      alert(`Failed to switch model to ${modelName}: ${err.message}`)
    } finally {
      setSwitchingModel('')
    }
  }

  if (loadingRecord) {
    return (
      <div className="card max-w-md mx-auto text-center py-14 space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-teal-600 dark:text-teal-400 mx-auto" />
        <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">Loading assessment report #{id}...</p>
      </div>
    )
  }

  if (recordError || !result) {
    return (
      <div className="card max-w-md mx-auto text-center py-14">
        <p className="text-slate-600 font-medium mb-4">
          {recordError || 'No prediction data available.'}
        </p>
        <button onClick={() => navigate('/')} className="btn-primary text-sm inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          Go to Risk Assessment
        </button>
      </div>
    )
  }

  const { shap_values, top_factors, model_consensus, consensus_summary, model_used } = result

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <button
          onClick={() => navigate('/')}
          className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          New Assessment
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            Print / PDF Report
          </button>
          <button
            onClick={() => navigate('/history')}
            className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
          >
            <History className="w-4 h-4" />
            View History
          </button>
        </div>
      </div>

      {/* Report Meta Banner for Saved Records */}
      {result.record_id && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
          <span>Assessment Record <strong className="font-mono text-slate-700 dark:text-slate-200">#{result.record_id}</strong></span>
          {result.timestamp && (
            <span>Recorded: {new Date(result.timestamp).toLocaleString()}</span>
          )}
        </div>
      )}

      {/* Main Risk Card */}
      <RiskResult result={result} />

      {/* Multi-Model Consensus */}
      <ModelConsensus
        consensus={model_consensus}
        summary={consensus_summary}
        activeModel={model_used}
        onSelectModel={inputs ? handleSelectModel : null}
        switchingModel={switchingModel}
      />

      {/* Top Contributing Factors */}
      {top_factors?.length > 0 && (
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Primary Risk Drivers ({model_used})
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {top_factors.map(f => (
              <span
                key={f}
                className="bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold px-3 py-1.5 rounded-lg"
              >
                {f}
              </span>
            ))}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5">
            Features with the strongest positive SHAP contribution toward elevated risk.
          </p>
        </div>
      )}

      {/* SHAP Chart */}
      <div className="card">
        <ShapChart shapValues={shap_values} />
      </div>

      {/* Interactive What-If Simulator */}
      {inputs && (
        <WhatIfSimulator
          baseInputs={inputs}
          baseResult={result}
          activeModel={model_used}
        />
      )}

      {/* Input Summary */}
      {inputs && (
        <div className="card">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 mb-4">
            Submitted Parameters
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(inputs).map(([key, val]) => (
              <div key={key} className="bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
                  {key.replace(/([A-Z])/g, ' $1')}
                </p>
                <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {val ?? '—'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Disclaimer */}
      <div className="flex items-start gap-3 bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        <Info className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800 dark:text-slate-200">Educational Disclaimer:</strong> This system is designed for
          academic and awareness purposes only and is not a clinical diagnostic tool. Always consult a
          qualified healthcare professional for formal diabetes screening (HbA1c, OGTT).
        </p>
      </div>
    </div>
  )
}
