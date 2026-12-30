
import { useEffect, useState } from 'react'
import './App.css'

const API = 'http://127.0.0.1:8000'

const emptyForm = {
  project_name: '',
  location: '',
  description: '',
  status: 'Pending',
  start_date: '',
  end_date: '',
  target_quantity: 0,
  completed_quantity: 0
}

function App() {
  const [token, setToken] = useState(
    sessionStorage.getItem('access_token') || ''
  )

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('user')) || null
    } catch {
      return null
    }
  })

  const [authMode, setAuthMode] = useState('login')
  const [authForm, setAuthForm] = useState({
    username: '',
    email: '',
    password: ''
  })
  const [authLoading, setAuthLoading] = useState(false)

  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState({ ...emptyForm })
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  }

  // LOGIN AND REGISTRATION

  const handleAuthChange = (e) => {
    setAuthForm({
      ...authForm,
      [e.target.name]: e.target.value
    })
  }

  const handleAuthSubmit = async (e) => {
    e.preventDefault()
    setAuthLoading(true)

    try {
      const endpoint = authMode === 'login' ? '/login' : '/register'

      const body = authMode === 'login'
        ? {
            email: authForm.email,
            password: authForm.password
          }
        : authForm

      const response = await fetch(`${API}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Something went wrong')
      }

      if (authMode === 'register') {
        alert('Registration successful! Please login.')
        setAuthMode('login')
        setAuthForm({
          username: '',
          email: authForm.email,
          password: ''
        })
      } else {
        sessionStorage.setItem('access_token', data.access_token)
        sessionStorage.setItem('user', JSON.stringify(data.user))

        setToken(data.access_token)
        setUser(data.user)
        setAuthForm({
          username: '',
          email: '',
          password: ''
        })

        alert('Login successful! Welcome to Akshaya Vana.')
      }
    } catch (error) {
      alert(error.message)
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = () => {
    sessionStorage.removeItem('access_token')
    sessionStorage.removeItem('user')

    setToken('')
    setUser(null)
    setProjects([])
    setShowForm(false)
    setEditingId(null)
    setForm({ ...emptyForm })

    alert('You have logged out successfully.')
  }

  // PROJECT MANAGEMENT

  const fetchProjects = async () => {
    setLoading(true)

    try {
      const response = await fetch(`${API}/projects`, {
        headers: authHeaders
      })

      if (!response.ok) {
        throw new Error('Unable to load projects')
      }

      const data = await response.json()
      setProjects(data.projects || [])
    } catch (error) {
      alert(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) {
      fetchProjects()
    } else {
      setProjects([])
      setLoading(false)
    }
  }, [token])

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value
    })
  }

  const openAddForm = () => {
    setEditingId(null)
    setForm({ ...emptyForm })
    setShowForm(true)
  }

  const openEditForm = (project) => {
    setEditingId(project.id)

    setForm({
      project_name: project.project_name?.trim() || '',
      location: project.location || '',
      description: project.description || '',
      status: project.status || 'Pending',
      start_date: project.start_date || '',
      end_date: project.end_date || '',
      target_quantity: project.target_quantity ?? 0,
      completed_quantity: project.completed_quantity ?? 0
    })

    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    const target = Number(form.target_quantity)
    const completed = Number(form.completed_quantity)

    if (target < 0 || completed < 0) {
      alert('Quantities cannot be negative.')
      return
    }

    if (completed > target) {
      alert('Completed quantity cannot exceed target quantity.')
      return
    }

    try {
      const url = editingId
        ? `${API}/projects/${editingId}`
        : `${API}/projects`

      const response = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          ...form,
          project_name: form.project_name.trim(),
          target_quantity: target,
          completed_quantity: completed
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Unable to save project')
      }

      alert(
        editingId
          ? 'Project updated successfully!'
          : 'Project added successfully!'
      )

      setForm({ ...emptyForm })
      setEditingId(null)
      setShowForm(false)
      await fetchProjects()
    } catch (error) {
      alert(error.message)
    }
  }

  const handleDelete = async (id) => {
    const confirmDelete = window.confirm(
      'Are you sure you want to delete this project?'
    )

    if (!confirmDelete) return

    try {
      const response = await fetch(`${API}/projects/${id}`, {
        method: 'DELETE',
        headers: authHeaders
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Unable to delete project')
      }

      alert('Project deleted successfully!')
      await fetchProjects()
    } catch (error) {
      alert(error.message)
    }
  }

  // DASHBOARD CALCULATIONS

  const pending = projects.filter(p => p.status === 'Pending').length
  const ongoing = projects.filter(p => p.status === 'Ongoing').length
  const completed = projects.filter(p => p.status === 'Completed').length

  const filteredProjects = projects.filter(project => {
    const matchesSearch =
      (project.project_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (project.location || '').toLowerCase().includes(search.toLowerCase())

    const matchesStatus =
      filter === 'All' || project.status === filter

    return matchesSearch && matchesStatus
  })

  // LOGIN AND REGISTER SCREEN

  if (!token) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h1>🌱 Akshaya Vana</h1>
          <p>Environmental Project Management System</p>

          <h2>
            {authMode === 'login' ? 'Welcome Back!' : 'Create Account'}
          </h2>

          <form onSubmit={handleAuthSubmit}>
            {authMode === 'register' && (
              <input
                type="text"
                name="username"
                placeholder="Username"
                value={authForm.username}
                onChange={handleAuthChange}
                minLength="3"
                required
              />
            )}

            <input
              type="email"
              name="email"
              placeholder="Email Address"
              value={authForm.email}
              onChange={handleAuthChange}
              required
            />

            <input
              type="password"
              name="password"
              placeholder="Password (minimum 8 characters)"
              value={authForm.password}
              onChange={handleAuthChange}
              minLength="8"
              required
            />

            <button type="submit" disabled={authLoading}>
              {authLoading
                ? 'Please wait...'
                : authMode === 'login'
                  ? 'Login'
                  : 'Register'}
            </button>
          </form>

          {authMode === 'login' ? (
            <p>
              Don't have an account?{' '}
              <button
                type="button"
                className="auth-switch"
                onClick={() => setAuthMode('register')}
              >
                Register here
              </button>
            </p>
          ) : (
            <p>
              Already have an account?{' '}
              <button
                type="button"
                className="auth-switch"
                onClick={() => setAuthMode('login')}
              >
                Login here
              </button>
            </p>
          )}
        </div>
      </div>
    )
  }

  // MAIN DASHBOARD

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <h2>🌱 Akshaya Vana</h2>
        <p className="sidebar-subtitle">Environmental Management</p>

        <nav>
          <a className="active" href="#dashboard">Dashboard</a>
          <a href="#projects">Projects</a>
        </nav>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <h1>Dashboard</h1>
            <p>Welcome, {user?.username || 'User'}!</p>
          </div>

          <button onClick={handleLogout}>
            Logout
          </button>
        </header>

        <section className="stats">
          <div className="stat-card">
            <h3>Total Projects</h3>
            <h1>{projects.length}</h1>
          </div>

          <div className="stat-card">
            <h3>Pending Projects</h3>
            <h1>{pending}</h1>
          </div>

          <div className="stat-card">
            <h3>Ongoing Projects</h3>
            <h1>{ongoing}</h1>
          </div>

          <div className="stat-card">
            <h3>Completed Projects</h3>
            <h1>{completed}</h1>
          </div>
        </section>

        <section className="projects-section" id="projects">
          <div className="section-header">
            <h2>Environmental Projects</h2>

            <button
              onClick={() => {
                if (showForm) {
                  setShowForm(false)
                  setEditingId(null)
                  setForm({ ...emptyForm })
                } else {
                  openAddForm()
                }
              }}
            >
              {showForm ? 'Close Form' : '+ Add Project'}
            </button>
          </div>

          {showForm && (
            <form className="project-form" onSubmit={handleSubmit}>
              <h2>{editingId ? 'Edit Project' : 'Add New Project'}</h2>

              <input
                name="project_name"
                placeholder="Project Name"
                value={form.project_name}
                onChange={handleChange}
                required
              />

              <input
                name="location"
                placeholder="Location"
                value={form.location}
                onChange={handleChange}
                required
              />

              <textarea
                name="description"
                placeholder="Project Description"
                value={form.description}
                onChange={handleChange}
              />

              <label>Status</label>
              <select name="status" value={form.status} onChange={handleChange}>
                <option value="Pending">Pending</option>
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
              </select>

              <label>Start Date</label>
              <input
                type="date"
                name="start_date"
                value={form.start_date}
                onChange={handleChange}
              />

              <label>End Date</label>
              <input
                type="date"
                name="end_date"
                value={form.end_date}
                onChange={handleChange}
              />

              <label>Target Quantity</label>
              <input
                type="number"
                name="target_quantity"
                min="0"
                value={form.target_quantity}
                onChange={handleChange}
                required
              />

              <label>Completed Quantity</label>
              <input
                type="number"
                name="completed_quantity"
                min="0"
                max={form.target_quantity}
                value={form.completed_quantity}
                onChange={handleChange}
                required
              />

              <button type="submit">
                {editingId ? 'Update Project' : 'Save Project'}
              </button>
            </form>
          )}

          <div className="project-filters">
            <input
              type="text"
              placeholder="Search project name or location..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <select value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="All">All Projects</option>
              <option value="Pending">Pending</option>
              <option value="Ongoing">Ongoing</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          {loading ? (
            <p>Loading projects...</p>
          ) : filteredProjects.length === 0 ? (
            <p>No matching projects found.</p>
          ) : (
            <div className="project-list">
              {filteredProjects.map(project => {
                const target = Number(project.target_quantity) || 0
                const quantity = Number(project.completed_quantity) || 0

                const progress = target > 0
                  ? Math.min((quantity / target) * 100, 100)
                  : 0

                return (
                  <div className="project-card" key={project.id}>
                    <div className="project-details">
                      <h3>{project.project_name}</h3>
                      <p>📍 {project.location}</p>
                      <p>{project.description}</p>
                      <p>Start: {project.start_date || 'Not set'}</p>
                      <p>End: {project.end_date || 'Not set'}</p>

                      <div className="progress-section">
                        <div className="progress-info">
                          <strong>Project Progress</strong>
                          <strong>{quantity} / {target}</strong>
                        </div>

                        <div
                          className="progress-track"
                          role="progressbar"
                          aria-valuenow={progress}
                          aria-valuemin="0"
                          aria-valuemax="100"
                          aria-label="Project progress"
                        >
                          <div
                            className="progress-fill"
                            style={{ width: `${progress}%` }}
                          />
                        </div>

                        <p className="progress-percentage">
                          {progress.toFixed(0)}% completed
                        </p>
                      </div>

                      <div className="project-actions">
                        <button
                          className="edit-btn"
                          onClick={() => openEditForm(project)}
                        >
                          Edit
                        </button>

                        <button
                          className="delete-btn"
                          onClick={() => handleDelete(project.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <span className={`status ${(project.status || 'Pending').toLowerCase()}`}>
                      {project.status}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <footer className="dashboard-footer">
          © 2026 Akshaya Vana | Environmental Project Management System
        </footer>
      </main>
    </div>
  )
}

export default App
