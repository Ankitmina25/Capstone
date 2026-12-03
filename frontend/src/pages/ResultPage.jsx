// pages/ResultPage.jsx
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, History, Info, TrendingUp } from 'lucide-react'
import RiskResult from '../components/RiskResult'
import ShapChart from '../components/ShapChart'

export default function ResultPage() {
  const location = useLocation()
  const navigate = useNavigate()

  const result = location.state?.result
  const inputs = location.state?.inputs

  if (!result) {
    return (
      <div className="card max-w-md mx-auto text-center py-14">
        <p className="text-slate-600 font-medium mb-4">No prediction data available.</p>
        <button onClick={() => navigate('/')} className="btn-primary text-sm inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          Go to Risk Assessment
        </button>
      </div>
    )
  }

  const { shap_values, top_factors } = result

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => navigate('/')}
          className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          New Assessment
        </button>
        <button
          onClick={() => navigate('/history')}
          className="btn-secondary text-xs sm:text-sm inline-flex items-center gap-2"
        >
          <History className="w-4 h-4" />
          View History
        </button>
      </div>

      {/* Main Risk Card */}
      <RiskResult result={result} />

      {/* Top Contributing Factors */}
      {top_factors?.length > 0 && (
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800">
              Primary Risk Drivers
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {top_factors.map(f => (
              <span
                key={f}
                className="bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold px-3 py-1.5 rounded-lg"
              >
                {f}
              </span>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2.5">
            Features with the strongest positive SHAP contribution toward elevated risk.
          </p>
        </div>
      )}

      {/* SHAP Chart */}
      <div className="card">
        <ShapChart shapValues={shap_values} />
      </div>

      {/* Input Summary */}
      {inputs && (
        <div className="card">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 mb-4">
            Submitted Parameters
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(inputs).map(([key, val]) => (
              <div key={key} className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                <p className="text-[11px] font-medium text-slate-500 capitalize">
                  {key.replace(/([A-Z])/g, ' $1')}
                </p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Disclaimer */}
      <div className="flex items-start gap-3 bg-slate-100/90 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800">Educational Disclaimer:</strong> This system is designed for
          academic and awareness purposes only and is not a clinical diagnostic tool. Always consult a
          qualified healthcare professional for formal diabetes screening (HbA1c, OGTT).
        </p>
      </div>
    </div>
  )
}
