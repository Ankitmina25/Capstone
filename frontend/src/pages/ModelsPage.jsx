// pages/ModelsPage.jsx
import { useEffect, useState } from 'react'
import { Award, GitBranch, LineChart, Sparkles, Terminal } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import ModelComparison from '../components/ModelComparison'
import { getCustomModelInfo, getGlobalFeatureImportance } from '../services/api'
import { useTheme } from '../context/ThemeContext'

const HIGHLIGHTS = [
  {
    name: 'XGBoost',
    tag: 'Primary Engine',
    icon: Award,
    accent: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    desc: 'Gradient-boosted trees with top test accuracy and native SHAP TreeExplainer integration.',
  },
  {
    name: 'Random Forest',
    tag: 'Bagged Ensemble',
    icon: GitBranch,
    accent: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    desc: 'Decision tree ensemble with top ROC-AUC, resilient to outliers and non-linear interactions.',
  },
  {
    name: 'Logistic Regression',
    tag: 'Linear Baseline',
    icon: LineChart,
    accent: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
    desc: 'Calibrated linear baseline providing transparent coefficient interpretability.',
  },
]

export default function ModelsPage() {
  const { isDark } = useTheme()
  const [featureImportance, setFeatureImportance] = useState([])
  const [customModel, setCustomModel] = useState(null)

  useEffect(() => {
    getGlobalFeatureImportance()
      .then(res => setFeatureImportance(res.features || []))
      .catch(() => setFeatureImportance([]))

    getCustomModelInfo()
      .then(setCustomModel)
      .catch(() => setCustomModel(null))
  }, [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Model Benchmarks &amp; Global Explainability
        </h1>
        <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
          Cross-validated performance metrics, tuned hyperparameters, and global feature importance across trained classifiers.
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
                <p className="font-bold text-slate-900 dark:text-white text-sm">{name}</p>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{tag}</span>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <ModelComparison />
      </div>

      {/* Global Feature Importance Chart */}
      {featureImportance.length > 0 && (
        <div className="card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-500/15 border border-teal-100 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Global Feature Importance (XGBoost vs Random Forest)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Normalized percentage contribution of each clinical marker across the training dataset.
              </p>
            </div>
          </div>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              data={featureImportance}
              layout="vertical"
              margin={{ top: 4, right: 24, bottom: 4, left: 135 }}
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis type="number" unit="%" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
              <YAxis type="category" dataKey="feature" tick={{ fontSize: 12, fill: isDark ? '#cbd5e1' : '#334155' }} width={130} />
              <Tooltip formatter={v => `${v}%`} />
              <Legend />
              <Bar dataKey="XGBoost" fill="#f59e0b" radius={[0, 4, 4, 0]} />
              <Bar dataKey="RandomForest" fill="#10b981" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Custom Dataset Pipeline Status */}
      <div className="card space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Custom Dataset Pipeline Status
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Train on any external diabetes CSV using <code className="font-mono text-slate-700 dark:text-slate-200">ml/train_custom.py</code>.
              </p>
            </div>
          </div>
          <span className={customModel ? 'badge-low' : 'badge-moderate'}>
            {customModel ? 'Custom Model Active' : 'Not Trained Yet'}
          </span>
        </div>

        {customModel ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 rounded-xl p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Accuracy</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white">
                {(((customModel.evaluation_metrics?.accuracy ?? customModel.metrics?.accuracy) || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 rounded-xl p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">ROC-AUC</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white">
                {(((customModel.evaluation_metrics?.roc_auc ?? customModel.metrics?.roc_auc) || 0) * 100).toFixed(1)}%
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 rounded-xl p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Features</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white">
                {(customModel.feature_names || customModel.feature_columns)?.length || 0}
              </p>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 rounded-xl p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Target Column</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white truncate">
                {customModel.target_column || '—'}
              </p>
            </div>
          </div>
        ) : (
          <code className="block text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-3 py-2 rounded-xl font-mono">
            cd backend &amp;&amp; python ml/train_custom.py --data data/diabetes.csv --target Outcome --overwrite
          </code>
        )}
      </div>
    </div>
  )
}
