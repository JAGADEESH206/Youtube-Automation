
import { useCallback, useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import {
  Activity, AlertCircle, ArrowUpRight,
  CheckCircle2, Clock3, Cloud, Database,
  FileVideo, FolderSearch, LayoutDashboard,
  Loader2, Menu, Play, RefreshCw, Settings,
  ShieldCheck, Video, X, Zap, Terminal, ExternalLink
} from 'lucide-react'
import './App.css'

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

type Page = 'Overview' | 'Videos' | 'Pipeline' | 'Run History' | 'Settings'

interface Stats {
  total_videos: number
  completed: number
  pending: number
  failed: number
  processing: number
}

interface VideoJob {
  id: string
  drive_file_id: string
  file_name: string
  full_path: string
  generated_title: string | null
  youtube_video_id: string | null
  youtube_url: string | null
  status: string
  error_log: string | null
  created_at: string
  updated_at: string
}

interface Run {
  id: string
  status: string
  output?: string
  errors?: string
  created_at?: string
  started_at?: string
  finished_at?: string
}

const emptyStats: Stats = {
  total_videos: 0,
  completed: 0,
  pending: 0,
  failed: 0,
  processing: 0,
}

const navigation = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Videos', icon: FileVideo },
  { name: 'Pipeline', icon: Zap },
  { name: 'Run History', icon: Activity },
  { name: 'Settings', icon: Settings },
] as const

function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString()
}

function StatusBadge({ status }: { status: string }) {
  const value = status.toUpperCase()
  const type =
    value === 'COMPLETED' ? 'success' :
    value === 'FAILED' ? 'danger' :
    value === 'RUNNING' || value === 'DOWNLOADING' ||
    value === 'TITLING' || value === 'UPLOADING'
      ? 'active' : 'pending'

  return (
    <span className={`status-badge ${type}`}>
      <span className="status-dot" />
      {value}
    </span>
  )
}

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [stats, setStats] = useState<Stats>(emptyStats)
  const [jobs, setJobs] = useState<VideoJob[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [apiOnline, setApiOnline] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [folderId, setFolderId] = useState('')
  const [busy, setBusy] = useState(false)
 const [notice, setNotice] = useState('')
const [mobileMenu, setMobileMenu] = useState(false)

// NimbleVault administrator authentication
const [token, setToken] = useState<string>(
  () => sessionStorage.getItem('nimblevault_token') || ''
)
const [password, setPassword] = useState('')
const [loginError, setLoginError] = useState('')
const [loginLoading, setLoginLoading] = useState(false)

  const loadData = useCallback(async (showLoader = false) => {
  if (!token) {
    setLoading(false)
    return
  }

  if (showLoader) setRefreshing(true)

  try {
    const health = await fetch(`${API}/api/health`)
    setApiOnline(health.ok)

    if (!health.ok) throw new Error('Backend health check failed')

    const headers = {
      Authorization: `Bearer ${token}`,
    }

    const [dashboardResponse, jobsResponse, runsResponse] =
      await Promise.all([
        fetch(`${API}/api/dashboard`, { headers }),
        fetch(`${API}/api/jobs`, { headers }),
        fetch(`${API}/api/runs`, { headers }),
      ])

    if (
      dashboardResponse.status === 401 ||
      jobsResponse.status === 401 ||
      runsResponse.status === 401
    ) {
      sessionStorage.removeItem('nimblevault_token')
      setToken('')
      setError('Your session expired. Please log in again.')
      return
    }

    if (
      !dashboardResponse.ok ||
      !jobsResponse.ok ||
      !runsResponse.ok
    ) {
      throw new Error('Unable to load dashboard data')
    }

    const [dashboard, jobData, runData] = await Promise.all([
      dashboardResponse.json(),
      jobsResponse.json(),
      runsResponse.json(),
    ])

    setStats(dashboard)
    setJobs(jobData)
    setRuns(runData)
    setError('')
  } catch (err) {
    setApiOnline(false)
    setError(
      err instanceof Error ? err.message : 'Unable to connect to API'
    )
  } finally {
    setLoading(false)
    setRefreshing(false)
  }
}, [token])
const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  setLoginLoading(true)
  setLoginError('')

  try {
    const response = await fetch(`${API}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })

    const result = await response.json()

    if (!response.ok) {
      throw new Error(result.detail || 'Login failed')
    }

    sessionStorage.setItem('nimblevault_token', result.access_token)
    setToken(result.access_token)
    setPassword('')
    setLoginError('')
  } catch (err) {
    setLoginError(
      err instanceof Error ? err.message : 'Unable to log in'
    )
  } finally {
    setLoginLoading(false)
  }
}

const handleLogout = () => {
  sessionStorage.removeItem('nimblevault_token')
  setToken('')
  setPassword('')
  setStats(emptyStats)
  setJobs([])
  setRuns([])
  setPage('Overview')
}

  useEffect(() => {
  if (!token) {
    setLoading(false)
    return
  }

  loadData()

  const timer = window.setInterval(() => loadData(), 5000)

  return () => window.clearInterval(timer)
}, [loadData, token])

  const startAction = async (
    endpoint: string,
    body?: object
  ) => {
    if (busy) return

    setBusy(true)
    setNotice('Starting operation...')

    try {
      const response = await fetch(`${API}${endpoint}`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  ...(body ? { body: JSON.stringify(body) } : {}),
})

if (response.status === 401) {
  handleLogout()
  throw new Error('Your session expired. Please log in again.')
}

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.detail || 'Operation failed')
      }

      setNotice(`${result.message || 'Operation started'} — Run ID: ${result.run_id}`)
      await loadData(true)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Operation failed')
    } finally {
      setBusy(false)
    }
  }

  const runPipeline = () => {
    if (folderId.trim().length < 5) {
      setNotice('Please enter a valid Google Drive folder ID.')
      return
    }

    startAction('/api/pipeline/run', {
      folder_id: folderId.trim(),
      dry_run: true,
    })
  }

  const scanDrive = () => {
    if (folderId.trim().length < 5) {
      setNotice('Please enter a valid Google Drive folder ID.')
      return
    }

    startAction('/api/pipeline/scan', {
      folder_id: folderId.trim(),
      dry_run: true,
    })
  }

  const completedPercent = stats.total_videos
    ? Math.round((stats.completed / stats.total_videos) * 100)
    : 0

  const statCards = [
    { label: 'Total videos', value: stats.total_videos, icon: Video, color: 'violet', change: 'All video jobs' },
    { label: 'Completed', value: stats.completed, icon: CheckCircle2, color: 'green', change: 'Successfully processed' },
    { label: 'Processing', value: stats.processing, icon: Activity, color: 'blue', change: 'Currently active' },
    { label: 'Pending', value: stats.pending, icon: Clock3, color: 'amber', change: 'Waiting in queue' },
    { label: 'Failed', value: stats.failed, icon: AlertCircle, color: 'red', change: 'Need attention' },
  ]
if (!token) {
  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <div className="login-brand-icon">
            <Zap size={24} />
          </div>
          <div>
            <strong>NimbleVault</strong>
            <span>Administrator access</span>
          </div>
        </div>

        <h1>Welcome back</h1>
        <p>Sign in to manage your video automation workspace.</p>

        <form onSubmit={handleLogin}>
          <label htmlFor="admin-password">
            Administrator password
          </label>

          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your admin password"
            autoComplete="current-password"
            required
          />

          {loginError && (
            <div role="alert" className="login-error">
              {loginError}
            </div>
          )}

          <button type="submit" disabled={loginLoading}>
            {loginLoading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="login-footer">
          Secure administrator sign-in
        </div>
      </div>
    </div>
  )
}
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-icon"><Zap size={22} /></div>
          <div>
            <h1>NimbleVault</h1>
            <span>VIDEO AUTOMATION</span>
          </div>
          <button className="mobile-close" onClick={() => setMobileMenu(false)}>
            <X size={19} />
          </button>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">N</div>
          <div>
            <strong>My Workspace</strong>
            <span>Personal account</span>
          </div>
          <span className="workspace-arrow">⌄</span>
        </div>

        <div className="nav-label">WORKSPACE</div>
        <nav className="navigation">
          {navigation.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={`nav-item ${page === name ? 'selected' : ''}`}
              onClick={() => {
                setPage(name)
                setMobileMenu(false)
              }}
            >
              <Icon size={18} />
              <span>{name}</span>
              {name === 'Videos' && jobs.length > 0 && (
                <span className="nav-count">{jobs.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="storage-card">
            <div className="storage-heading">
              <Cloud size={17} />
              <span>Automation status</span>
            </div>
            <div className="storage-status">
              <span className={`connection-dot ${apiOnline ? 'online' : ''}`} />
              {apiOnline ? 'API connected' : 'API disconnected'}
            </div>
            <p>Connected to your local FastAPI service.</p>
          </div>
          <div className="profile">
            <div className="profile-avatar">NV</div>
            <div>
              <strong>NimbleVault User</strong>
              <span>Administrator</span>
            </div>
            <Settings size={17} />
          </div>
        </div>
      </aside>

      {mobileMenu && (
        <button className="mobile-overlay" onClick={() => setMobileMenu(false)} />
      )}

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setMobileMenu(true)}>
              <Menu size={21} />
            </button>
            <div className="breadcrumb">
              <span>Workspace</span><span>/</span><strong>{page}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div className={`api-indicator ${apiOnline ? 'connected' : ''}`}>
              <span className="connection-dot" />
              {apiOnline ? 'System operational' : 'API offline'}
            </div>
            <button
              className="icon-button"
              title="Refresh data"
              onClick={() => loadData(true)}
              disabled={refreshing}
            >
              <RefreshCw size={17} className={refreshing ? 'spinning' : ''} />
            </button>
            <button
  className="secondary-button"
  onClick={handleLogout}
>
  Log out
</button>
            <div className="top-avatar">NV</div>
          </div>
        </header>

        <div className="page-content">
          {error && (
            <div className="error-banner">
              <AlertCircle size={18} />
              <span>{error}. Check that your FastAPI server is running.</span>
              <button onClick={() => loadData(true)}>Retry</button>
            </div>
          )}

          {notice && (
            <div className="notice-banner">
              <Activity size={17} />
              <span>{notice}</span>
              <button onClick={() => setNotice('')}><X size={16} /></button>
            </div>
          )}

          {page === 'Overview' && (
            <>
              <section className="welcome-section">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> AUTOMATION OVERVIEW</div>
                  <h2>Welcome to <span>NimbleVault.</span></h2>
                  <p>Manage your video automation workflow from one place.</p>
                </div>
                <button className="primary-button" onClick={() => setPage('Pipeline')}>
                  <Play size={16} fill="currentColor" /> Open pipeline
                </button>
              </section>

              <section className="stats-grid">
                {statCards.map(({ label, value, icon: Icon, color, change }) => (
                  <div className="stat-card" key={label}>
                    <div className="stat-top">
                      <span>{label}</span>
                      <div className={`stat-icon ${color}`}><Icon size={19} /></div>
                    </div>
                    <div className="stat-value">
                      {loading ? '—' : value}
                    </div>
                    <div className="stat-footer">{change}</div>
                  </div>
                ))}
              </section>

              <section className="overview-grid">
                <div className="panel completion-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Processing overview</h3>
                      <p>Your video processing performance</p>
                    </div>
                    <span className="panel-icon"><Activity size={18} /></span>
                  </div>
                  <div className="completion-content">
                    <div className="completion-ring" style={{ '--progress': `${completedPercent}%` } as CSSProperties}>
                      <div className="ring-inner">
                        <strong>{completedPercent}%</strong>
                        <span>Completed</span>
                      </div>
                    </div>
                    <div className="legend">
                      <div><i className="legend-dot green" /> Completed <strong>{stats.completed}</strong></div>
                      <div><i className="legend-dot amber" /> Pending <strong>{stats.pending}</strong></div>
                      <div><i className="legend-dot blue" /> Processing <strong>{stats.processing}</strong></div>
                      <div><i className="legend-dot red" /> Failed <strong>{stats.failed}</strong></div>
                    </div>
                  </div>
                </div>

                <div className="panel quick-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Quick actions</h3>
                      <p>Start an automation task</p>
                    </div>
                    <span className="panel-icon"><Zap size={18} /></span>
                  </div>
                  <button className="quick-action" onClick={() => setPage('Pipeline')}>
                    <div className="quick-icon violet"><Play size={18} /></div>
                    <div><strong>Run pipeline</strong><span>Process videos in dry-run mode</span></div>
                    <ArrowUpRight size={17} />
                  </button>
                  <button className="quick-action" onClick={() => setPage('Videos')}>
                    <div className="quick-icon blue"><FileVideo size={18} /></div>
                    <div><strong>View videos</strong><span>Explore your video jobs</span></div>
                    <ArrowUpRight size={17} />
                  </button>
                  <button className="quick-action" onClick={() => setPage('Run History')}>
                    <div className="quick-icon green"><Terminal size={18} /></div>
                    <div><strong>Run history</strong><span>Inspect automation executions</span></div>
                    <ArrowUpRight size={17} />
                  </button>
                </div>
              </section>

              <section className="panel table-panel">
                <div className="panel-heading">
                  <div>
                    <h3>Recent video jobs</h3>
                    <p>Latest activity from your automation workflow</p>
                  </div>
                  <button className="text-button" onClick={() => setPage('Videos')}>
                    View all <ArrowUpRight size={15} />
                  </button>
                </div>
                <JobTable jobs={jobs.slice(0, 5)} loading={loading} />
              </section>
            </>
          )}

          {page === 'Videos' && (
            <>
              <PageHeading title="Video Manager" subtitle="View and manage your Google Drive video processing jobs." />
              <section className="stats-grid compact-stats">
                {statCards.slice(0, 4).map(({ label, value, icon: Icon, color }) => (
                  <div className="stat-card" key={label}>
                    <div className="stat-top"><span>{label}</span><div className={`stat-icon ${color}`}><Icon size={19} /></div></div>
                    <div className="stat-value">{value}</div>
                  </div>
                ))}
              </section>
              <section className="panel table-panel">
                <div className="panel-heading">
                  <div><h3>All video jobs</h3><p>{jobs.length} jobs found in your database</p></div>
                  <button className="secondary-button" onClick={() => loadData(true)}><RefreshCw size={15} /> Refresh</button>
                </div>
                <JobTable jobs={jobs} loading={loading} />
              </section>
            </>
          )}

          {page === 'Pipeline' && (
            <>
              <PageHeading title="Automation Pipeline" subtitle="Scan, inspect and process videos using your existing automation services." />
              <section className="pipeline-banner">
                <div className="pipeline-banner-icon"><Zap size={25} /></div>
                <div><strong>Safe execution mode</strong><p>Pipeline runs are configured for dry-run. Public YouTube uploads are not enabled by this dashboard.</p></div>
                <ShieldCheck size={22} />
              </section>
              <section className="panel pipeline-form">
                <div className="panel-heading">
                  <div><h3>Pipeline configuration</h3><p>Provide your Google Drive folder ID to begin.</p></div>
                  <span className="panel-icon"><FolderSearch size={19} /></span>
                </div>
                <label htmlFor="folder-id">Google Drive folder ID</label>
                <input
                  id="folder-id"
                  className="folder-input"
                  value={folderId}
                  onChange={(event) => setFolderId(event.target.value)}
                  placeholder="Enter your Google Drive folder ID"
                />
                <p className="input-help">Use the folder ID from your Google Drive folder URL. Do not enter the full URL.</p>
                <div className="pipeline-actions">
                  <button className="secondary-button" disabled={busy} onClick={scanDrive}>
                    <FolderSearch size={17} /> Scan Drive
                  </button>
                  <button className="primary-button" disabled={busy} onClick={runPipeline}>
                    {busy ? <Loader2 className="spinning" size={17} /> : <Play size={16} fill="currentColor" />}
                    Run dry-run pipeline
                  </button>
                </div>
                <div className="dry-run-note"><ShieldCheck size={16} /> Dry-run is enabled. No public uploads will be requested.</div>
              </section>
              <section className="panel">
                <div className="panel-heading"><div><h3>Pipeline stages</h3><p>Existing automation workflow</p></div></div>
                <div className="pipeline-stages">
                  {[
                    ['01', 'Google Drive scan', 'Find video files in the selected folder', FolderSearch],
                    ['02', 'Video processing', 'Run the existing video pipeline script', FileVideo],
                    ['03', 'AI title generation', 'Generate metadata using your configured AI service', Zap],
                    ['04', 'YouTube workflow', 'Prepare upload workflow according to backend settings', Cloud],
                  ].map(([number, title, description, Icon]) => {
                    const StageIcon = Icon as typeof Zap
                    return <div className="stage" key={String(number)}>
                      <div className="stage-number">{String(number)}</div>
                      <div className="stage-icon"><StageIcon size={19} /></div>
                      <div><strong>{String(title)}</strong><span>{String(description)}</span></div>
                    </div>
                  })}
                </div>
              </section>
            </>
          )}

          {page === 'Run History' && (
            <>
              <PageHeading title="Run History" subtitle="Monitor automation execution status and inspect output." />
              <section className="stats-grid compact-stats">
                <div className="stat-card"><div className="stat-top"><span>Total runs</span><Activity size={19}/></div><div className="stat-value">{runs.length}</div></div>
                <div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCircle2 size={19}/></div><div className="stat-value">{runs.filter(r => r.status === 'COMPLETED').length}</div></div>
                <div className="stat-card"><div className="stat-top"><span>Running</span><Loader2 size={19}/></div><div className="stat-value">{runs.filter(r => ['RUNNING', 'QUEUED'].includes(r.status)).length}</div></div>
                <div className="stat-card"><div className="stat-top"><span>Failed</span><AlertCircle size={19}/></div><div className="stat-value">{runs.filter(r => r.status === 'FAILED').length}</div></div>
              </section>
              <section className="panel table-panel">
                <div className="panel-heading"><div><h3>Execution history</h3><p>Runs currently available in the backend memory</p></div><button className="secondary-button" onClick={() => loadData(true)}><RefreshCw size={15}/> Refresh</button></div>
                {runs.length === 0 ? <EmptyState icon={Activity} title="No runs yet" description="Your pipeline executions will appear here." /> :
                  <div className="run-list">
                    {runs.map(run => <div className="run-row" key={run.id}>
                      <div className="run-icon"><Terminal size={18}/></div>
                      <div className="run-info"><strong>Pipeline execution</strong><span>{run.id}</span><small>{formatDate(run.created_at)}</small></div>
                      <StatusBadge status={run.status}/>
                    </div>)}
                  </div>
                }
              </section>
            </>
          )}

          {page === 'Settings' && (
            <>
              <PageHeading title="Settings" subtitle="Check your application connection and environment." />
              <section className="panel settings-panel">
                <div className="panel-heading"><div><h3>Backend connection</h3><p>FastAPI service configuration</p></div><Database size={21}/></div>
                <div className="setting-row"><div><strong>API base URL</strong><span>{API}</span></div><StatusBadge status={apiOnline ? 'COMPLETED' : 'FAILED'}/></div>
                <div className="setting-row"><div><strong>Health endpoint</strong><span>/api/health</span></div><span className="setting-value">{apiOnline ? 'Healthy' : 'Unavailable'}</span></div>
                <div className="setting-row"><div><strong>Data refresh</strong><span>Automatic polling</span></div><span className="setting-value">Every 5 seconds</span></div>
                <div className="setting-row"><div><strong>Execution safety</strong><span>Pipeline requests from this dashboard</span></div><StatusBadge status="COMPLETED"/></div>
                <div className="setting-row"><div><strong>Live uploads</strong><span>Not enabled by this dashboard</span></div><span className="setting-value">Protected</span></div>
                <button className="secondary-button settings-refresh" onClick={() => loadData(true)}><RefreshCw size={16}/> Test connection</button>
              </section>
              <section className="panel">
                <div className="panel-heading"><div><h3>About NimbleVault</h3><p>Video automation workspace</p></div></div>
                <p className="about-text">NimbleVault connects a React dashboard to your existing FastAPI automation backend. Existing backend services and credentials remain in the backend.</p>
              </section>
            </>
          )}
        </div>

        <footer className="footer">
          <span>© 2026 NimbleVault</span>
          <span><span className={`connection-dot ${apiOnline ? 'online' : ''}`} /> {apiOnline ? 'All systems operational' : 'Waiting for API'}</span>
          <span>Built for video automation <Zap size={13}/></span>
        </footer>
      </main>
    </div>
  )
}

function PageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <section className="welcome-section page-heading">
    <div><div className="eyebrow"><span className="eyebrow-line"/> WORKSPACE</div><h2>{title}</h2><p>{subtitle}</p></div>
  </section>
}

function EmptyState({ icon: Icon, title, description }: { icon: typeof Activity; title: string; description: string }) {
  return <div className="empty-state"><div><Icon size={25}/></div><strong>{title}</strong><p>{description}</p></div>
}

function JobTable({ jobs, loading }: { jobs: VideoJob[]; loading: boolean }) {
  if (loading) return <div className="table-empty"><Loader2 className="spinning" size={22}/> Loading video jobs...</div>
  if (!jobs.length) return <EmptyState icon={Video} title="No video jobs yet" description="Your Google Drive video jobs will appear here when they are added to the database." />

  return <div className="table-scroll">
    <table className="jobs-table">
      <thead><tr><th>VIDEO</th><th>GENERATED TITLE</th><th>STATUS</th><th>CREATED</th><th>YOUTUBE</th></tr></thead>
      <tbody>
        {jobs.map(job => <tr key={job.id}>
          <td><div className="file-cell"><div className="file-icon"><FileVideo size={17}/></div><div><strong>{job.file_name}</strong><span>{job.id.slice(0, 8)}</span></div></div></td>
          <td className="title-cell">{job.generated_title || 'Not generated yet'}</td>
          <td><StatusBadge status={job.status}/></td>
          <td className="date-cell">{formatDate(job.created_at)}</td>
          <td>{job.youtube_url ? <a className="youtube-link" href={job.youtube_url} target="_blank" rel="noreferrer">Open <ExternalLink size={13}/></a> : '—'}</td>
        </tr>)}
      </tbody>
    </table>
  </div>
}

export default App
