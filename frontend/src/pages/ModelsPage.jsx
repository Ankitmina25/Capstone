// pages/ModelsPage.jsx
import { Award, GitBranch, LineChart } from 'lucide-react'
import ModelComparison from '../components/ModelComparison'

const HIGHLIGHTS = [
  {
    name: 'XGBoost',
    tag: 'Primary Engine',
    icon: Award,
    accent: 'bg-amber-50 text-amber-700 border-amber-200',
    desc: 'Gradient-boosted trees with top ROC-AUC and native SHAP TreeExplainer integration.',
  },
  {
    name: 'Random Forest',
    tag: 'Bagged Ensemble',
    icon: GitBranch,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    desc: 'Decision tree ensemble resilient to outliers and non-linear feature interactions.',
  },
  {
    name: 'Logistic Regression',
    tag: 'Linear Baseline',
    icon: LineChart,
    accent: 'bg-blue-50 text-blue-700 border-blue-200',
    desc: 'Calibrated linear baseline providing transparent coefficient interpretability.',
  },
]

export default function ModelsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          Model Benchmarks
        </h1>
        <p className="text-slate-600 text-sm mt-1">
          Cross-validated performance metrics across all 5 trained classifiers on the Pima Diabetes dataset.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {HIGHLIGHTS.map(({ name, tag, icon: Icon, accent, desc }) => (
          <div key={name} className="card">
            <div className="flex items-center gap-3 mb-2.5">
              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${accent}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900 text-sm">{name}</p>
                <span className="text-[11px] font-semibold text-slate-500">{tag}</span>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <ModelComparison />
      </div>
    </div>
  )
}
