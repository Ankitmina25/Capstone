// pages/HistoryPage.jsx
import HistoryTable from '../components/HistoryTable'

export default function HistoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          Prediction History
        </h1>
        <p className="text-slate-600 text-sm mt-1">
          Audit log of past diabetes risk assessments stored in MySQL.
        </p>
      </div>
      <div className="card">
        <HistoryTable />
      </div>
    </div>
  )
}
