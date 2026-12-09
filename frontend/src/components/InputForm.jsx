// components/InputForm.jsx
// Structured clinical parameter input form with validation and sample presets.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RotateCcw,
  User,
  HeartPulse,
} from 'lucide-react'
import { predictDiabetes } from '../services/api'

const FIELD_GROUPS = [
  {
    title: 'Patient Profile',
    icon: User,
    fields: [
      {
        key: 'age',
        label: 'Age',
        type: 'number', min: 1, max: 120, step: 1,
        unit: 'yrs',
        hint: 'Range: 1 – 120 years',
        placeholder: '35',
      },
      {
        key: 'pregnancies',
        label: 'Pregnancies',
        type: 'number', min: 0, max: 20, step: 1,
        unit: 'count',
        hint: 'Enter 0 if none or male',
        placeholder: '2',
      },
      {
        key: 'diabetesPedigreeFunction',
        label: 'Diabetes Pedigree',
        type: 'number', min: 0, max: 3, step: 0.001,
        unit: 'score',
        hint: 'Family history score (0.0 – 3.0)',
        placeholder: '0.472',
      },
    ],
  },
  {
    title: 'Metabolic & Clinical Vitals',
    icon: HeartPulse,
    fields: [
      {
        key: 'glucose',
        label: 'Plasma Glucose',
        type: 'number', min: 50, max: 300, step: 1,
        unit: 'mg/dL',
        hint: '2h OGTT (normal < 140 mg/dL)',
        placeholder: '120',
      },
      {
        key: 'bloodPressure',
        label: 'Diastolic BP',
        type: 'number', min: 30, max: 180, step: 1,
        unit: 'mm Hg',
        hint: 'Normal: 60 – 80 mm Hg',
        placeholder: '72',
      },
      {
        key: 'bmi',
        label: 'Body Mass Index',
        type: 'number', min: 10, max: 80, step: 0.1,
        unit: 'kg/m²',
        hint: 'Healthy range: 18.5 – 24.9',
        placeholder: '28.5',
      },
      {
        key: 'skinThickness',
        label: 'Skin Thickness',
        type: 'number', min: 0, max: 100, step: 1,
        unit: 'mm',
        hint: 'Triceps fold (0 if unknown)',
        placeholder: '20',
      },
      {
        key: 'insulin',
        label: '2h Serum Insulin',
        type: 'number', min: 0, max: 900, step: 1,
        unit: 'μU/mL',
        hint: 'Enter 0 if unknown',
        placeholder: '80',
      },
    ],
  },
]

const MODEL_OPTIONS = [
  { value: 'XGBoost',            label: 'XGBoost (Recommended — Best Accuracy)' },
  { value: 'RandomForest',       label: 'Random Forest (Best ROC-AUC)' },
  { value: 'KNN',                label: 'K-Nearest Neighbors (Highest Recall)' },
  { value: 'SVM',                label: 'SVM (RBF Kernel)' },
  { value: 'LogisticRegression', label: 'Logistic Regression (Linear Baseline)' },
]

const ALL_FIELDS = FIELD_GROUPS.flatMap(g => g.fields)
const INITIAL_VALUES = Object.fromEntries(ALL_FIELDS.map(f => [f.key, '']))

export default function InputForm() {
  const navigate = useNavigate()
  const [values, setValues] = useState(INITIAL_VALUES)
  const [selectedModel, setSelectedModel] = useState('XGBoost')
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState('')

  function validate() {
    const newErrors = {}
    ALL_FIELDS.forEach(({ key, min, max, label }) => {
      const val = values[key]
      if (val === '' || val === null || val === undefined) {
        newErrors[key] = `${label} is required.`
      } else if (isNaN(Number(val))) {
        newErrors[key] = `${label} must be a valid number.`
      } else if (Number(val) < min || Number(val) > max) {
        newErrors[key] = `Must be between ${min} and ${max}.`
      }
    })
    return newErrors
  }

  function handleChange(e) {
    const { name, value } = e.target
    setValues(prev => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }))
    setApiError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const validationErrors = validate()
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    setLoading(true)
    setApiError('')
    try {
      const payload = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, Number(v)])
      )
      const result = await predictDiabetes(payload, { model: selectedModel })
      navigate('/result', { state: { result, inputs: payload } })
    } catch (err) {
      setApiError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function handleReset() {
    setValues(INITIAL_VALUES)
    setErrors({})
    setApiError('')
  }

  function fillExample(type) {
    if (type === 'high') {
      setValues({
        pregnancies: '8', glucose: '183', bloodPressure: '64',
        skinThickness: '0', insulin: '0', bmi: '33.6',
        diabetesPedigreeFunction: '0.672', age: '50',
      })
    } else {
      setValues({
        pregnancies: '1', glucose: '89', bloodPressure: '66',
        skinThickness: '23', insulin: '94', bmi: '24.1',
        diabetesPedigreeFunction: '0.167', age: '24',
      })
    }
    setErrors({})
    setApiError('')
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-7">
      {/* Quick-fill toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Clinical Input Parameters</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">All 8 parameters are used by the XGBoost pipeline.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fillExample('low')}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-500/25 transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Low-Risk Sample
          </button>
          <button
            type="button"
            onClick={() => fillExample('high')}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 dark:hover:bg-rose-500/25 transition-colors"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            High-Risk Sample
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Grouped Sections */}
      {FIELD_GROUPS.map(({ title, icon: GroupIcon, fields }) => (
        <div key={title} className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            <GroupIcon className="w-4 h-4" />
            <span>{title}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map(({ key, label, type, min, max, step, unit, hint, placeholder }) => (
              <div key={key}>
                <label htmlFor={key} className="label">
                  {label}
                </label>
                <div className="relative">
                  <input
                    id={key}
                    name={key}
                    type={type}
                    min={min}
                    max={max}
                    step={step}
                    value={values[key]}
                    onChange={handleChange}
                    placeholder={placeholder}
                    className={`input-field pr-16 font-mono ${
                      errors[key] ? 'border-rose-400 ring-2 ring-rose-500/20 bg-rose-50/30' : ''
                    }`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 pointer-events-none">
                    {unit}
                  </span>
                </div>
                {errors[key] ? (
                  <p className="mt-1 text-xs text-rose-600 font-medium">{errors[key]}</p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* API Error */}
      {apiError && (
        <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{apiError}</span>
        </div>
      )}

      {/* Classifier Selection + Submit */}
      <div className="pt-2 space-y-4 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <label htmlFor="modelSelect" className="label mb-0.5">
              Primary Explainer Model
            </label>
            <p className="text-[11px] text-slate-400">
              All 5 models run for consensus; selected model computes SHAP attribution.
            </p>
          </div>
          <select
            id="modelSelect"
            value={selectedModel}
            onChange={e => setSelectedModel(e.target.value)}
            className="input-field sm:w-72 text-xs font-medium"
          >
            {MODEL_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full flex items-center justify-center gap-2 text-sm sm:text-base"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Running {selectedModel} + SHAP Analysis...
            </>
          ) : (
            <>
              Run Risk Assessment
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </form>
  )
}
