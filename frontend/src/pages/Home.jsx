// pages/Home.jsx
import { ShieldCheck, Sparkles, Cpu, Layers, FileSpreadsheet } from 'lucide-react'
import InputForm from '../components/InputForm'

const PIPELINE_STEPS = [
  {
    icon: FileSpreadsheet,
    title: '1. Clinical Preprocessing',
    desc: 'Missing physiological zeros are median-imputed and standardized against training distributions.',
  },
  {
    icon: Cpu,
    title: '2. XGBoost Inference',
    desc: 'Evaluates calibrated risk probability across 8 metabolic and demographic markers.',
  },
  {
    icon: Layers,
    title: '3. SHAP Attribution',
    desc: 'Computes per-feature Shapley values so every risk score is transparent and explainable.',
  },
]

export default function Home() {
  return (
    <div className="space-y-8">
      {/* Page Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-500/15 border border-teal-200/80 dark:border-teal-500/30 text-teal-800 dark:text-teal-300 text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            SHAP-Powered Explainable AI
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            Diabetes Risk Assessment
          </h1>
          <p className="mt-2 text-slate-600 dark:text-slate-300 max-w-2xl text-sm sm:text-base">
            Enter patient health parameters to compute a calibrated diabetes risk score
            along with feature-level SHAP explanations.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 self-start md:self-auto shadow-sm">
          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <span>Primary Engine: <strong className="text-slate-800 dark:text-white">XGBoost + TreeSHAP</strong></span>
        </div>
      </section>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Card */}
        <div className="lg:col-span-8 card">
          <InputForm />
        </div>

        {/* Clinical Sidebar */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="card">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 mb-4">
              How It Works
            </h2>
            <div className="space-y-4">
              {PIPELINE_STEPS.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-500/15 border border-teal-100 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 dark:bg-slate-900/95 dark:border dark:border-slate-800 text-slate-100 p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-400 mb-2">
              Risk Tier Thresholds
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Low Risk
                </span>
                <span className="font-mono text-slate-300">&lt; 35%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Moderate Risk
                </span>
                <span className="font-mono text-slate-300">35% – 65%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  High Risk
                </span>
                <span className="font-mono text-slate-300">&gt; 65%</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-4 pt-3 border-t border-slate-800 leading-relaxed">
              Educational tool only — not a medical diagnosis. Consult a licensed clinician for formal screening.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
