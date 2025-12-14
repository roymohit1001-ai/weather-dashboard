import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const HARD_USER = 'admin'
const HARD_PASS = 'Password1234'

const Login = ({ onSuccess }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (username === HARD_USER && password === HARD_PASS) {
      setError('')
      onSuccess()
      return
    }
    setError('Invalid username or password')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-purple-900 to-slate-800 p-6">
      <div className="w-full max-w-md bg-slate-800/80 backdrop-blur-sm border border-purple-700/30 rounded-2xl p-6 shadow-xl">
        <h1 className="text-2xl font-bold text-white mb-2 text-center">Welcome back</h1>
        <p className="text-sm text-slate-300 mb-6 text-center">Sign in to access the Air Quality Dashboard</p>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-slate-300 text-sm">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 w-full px-4 py-2 rounded-lg bg-slate-700/60 text-white border border-slate-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
              placeholder="username"
            />
          </div>

          <div>
            <label className="text-slate-300 text-sm">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full px-4 py-2 rounded-lg bg-slate-700/60 text-white border border-slate-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
              placeholder="Password"
            />
          </div>

          {error && <div className="text-sm text-red-300 bg-red-900/20 p-2 rounded">{error}</div>}

          <button
            type="submit"
            className="w-full mt-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white py-2.5 rounded-lg font-medium shadow-md hover:opacity-95 transition"
          >
            Sign in
          </button>

          
        </form>
      </div>
    </div>
  )
}

const DashboardWrapper = ({ onLogout }) => {
  return (
    <div className="min-h-screen">
      {/* removed fixed logout button - moved to App's account menu */}
      <App onLogout={onLogout} />
    </div>
  )
}

const RootApp = () => {
  const [authenticated, setAuthenticated] = useState(() => {
    // simple persistence
    return localStorage.getItem('aq_user') === '1'
  })

  const handleSuccess = () => {
    localStorage.setItem('aq_user', '1')
    setAuthenticated(true)
  }

  const handleLogout = () => {
    localStorage.removeItem('aq_user')
    setAuthenticated(false)
  }

  return authenticated ? <DashboardWrapper onLogout={handleLogout} /> : <Login onSuccess={handleSuccess} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
)
