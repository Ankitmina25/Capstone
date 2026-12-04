import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Navbar from './components/Navbar'
import Home from './pages/Home'
import ResultPage from './pages/ResultPage'
import HistoryPage from './pages/HistoryPage'
import ModelsPage from './pages/ModelsPage'
import BatchPage from './pages/BatchPage'

export default function App() {
  return (
    <Router>
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
          <Routes>
            <Route path="/"           element={<Home />} />
            <Route path="/result"     element={<ResultPage />} />
            <Route path="/result/:id" element={<ResultPage />} />
            <Route path="/batch"      element={<BatchPage />} />
            <Route path="/history"    element={<HistoryPage />} />
            <Route path="/models"     element={<ModelsPage />} />
          </Routes>
        </main>
        <footer className="border-t border-slate-200/70 bg-white/60 py-5 mt-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <p>GlucoSense XAI — Explainable Machine Learning Capstone</p>
            <p>Educational &amp; awareness use only. Not a substitute for professional medical diagnosis.</p>
          </div>
        </footer>
      </div>
    </Router>
  )
}
