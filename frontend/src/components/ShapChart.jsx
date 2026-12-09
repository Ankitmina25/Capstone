// components/ShapChart.jsx
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ResponsiveContainer, Cell,
} from 'recharts'
import { useTheme } from '../context/ThemeContext'

const FEATURE_LABELS = {
  Pregnancies:              'Pregnancies',
  Glucose:                  'Glucose (mg/dL)',
  BloodPressure:            'Blood Pressure',
  SkinThickness:            'Skin Thickness',
  Insulin:                  'Insulin (μU/mL)',
  BMI:                      'BMI (kg/m²)',
  DiabetesPedigreeFunction: 'Diabetes Pedigree',
  Age:                      'Age (years)',
}

export default function ShapChart({ shapValues }) {
  const { isDark } = useTheme()
  if (!shapValues) return null

  const data = Object.entries(shapValues)
    .map(([feature, value]) => ({
      feature: FEATURE_LABELS[feature] || feature,
      value,
      absVal: Math.abs(value),
    }))
    .sort((a, b) => b.absVal - a.absVal)

  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const v = payload[0].value
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-3 text-xs">
        <p className="font-semibold text-slate-800 dark:text-slate-100">{payload[0].payload.feature}</p>
        <p className={`font-mono font-semibold mt-1 ${v > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
          SHAP: {v > 0 ? '+' : ''}{v.toFixed(4)}
        </p>
        <p className="text-slate-500 dark:text-slate-400 mt-1">
          {v > 0 ? 'Pushes risk higher' : 'Pushes risk lower'}
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">SHAP Feature Attribution</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            How each parameter shifted this prediction relative to the baseline.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
            Increases Risk
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            Decreases Risk
          </span>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={320}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 130 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? '#334155' : '#e2e8f0'} />
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
            tickFormatter={v => v.toFixed(2)}
          />
          <YAxis
            type="category"
            dataKey="feature"
            tick={{ fontSize: 12, fill: isDark ? '#cbd5e1' : '#334155' }}
            width={125}
          />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine x={0} stroke={isDark ? '#64748b' : '#94a3b8'} strokeWidth={1.5} />
          <Bar dataKey="value" radius={[0, 5, 5, 0]}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.value >= 0 ? '#f43f5e' : '#10b981'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
