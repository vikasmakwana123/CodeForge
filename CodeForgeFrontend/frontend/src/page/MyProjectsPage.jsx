import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import api, { useAuthStatus } from '../api'
import './MyProjectsPage.css'

function MyProjectsPage() {
  const isAuthenticated = useAuthStatus()
  const [projects, setProjects] = useState([])
  const [sharedProjects, setSharedProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [downloadingId, setDownloadingId] = useState(null)
  const [downloadError, setDownloadError] = useState('')
  const [projectActionError, setProjectActionError] = useState('')
  const [deletingId, setDeletingId] = useState(null)
  const [inviteProjectId, setInviteProjectId] = useState(null)
  const [inviteEmails, setInviteEmails] = useState({})
  const [inviteMessages, setInviteMessages] = useState({})
  const [collaborators, setCollaborators] = useState({})
  const [collaboratorMessages, setCollaboratorMessages] = useState({})
  const [collaboratorsLoading, setCollaboratorsLoading] = useState({})

  useEffect(() => {
    if (!isAuthenticated) return undefined

    let active = true
    Promise.all([api.get('/api/projects'), api.get('/api/projects/shared')])
      .then(([ownedResponse, sharedResponse]) => {
        if (active) {
          setProjects(ownedResponse.data)
          setSharedProjects(sharedResponse.data)
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message
              || requestError.response?.data?.detail
              || 'Could not load your projects.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [isAuthenticated, reloadKey])

  if (!isAuthenticated) return <Navigate to="/login" replace />

  const retryLoading = () => {
    setLoading(true)
    setError('')
    setReloadKey((current) => current + 1)
  }

  const downloadProject = async (event, project) => {
    event.preventDefault()
    event.stopPropagation()
    setDownloadError('')
    setDownloadingId(project.id)
    try {
      const response = await api.get(`/api/projects/${project.id}/download`, { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `${project.name}.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setDownloadError(requestError.response?.data?.message || 'Could not download this project.')
    } finally {
      setDownloadingId(null)
    }
  }

  const deleteProject = async (project) => {
    if (!window.confirm(`Delete "${project.name}"? This will permanently remove the project and its files.`)) return
    setProjectActionError('')
    setDeletingId(project.id)
    try {
      await api.delete(`/api/projects/${project.id}`)
      setProjects((current) => current.filter((item) => item.id !== project.id))
    } catch (requestError) {
      setProjectActionError(requestError.response?.data?.detail || requestError.response?.data?.message || `Could not delete ${project.name}.`)
    } finally {
      setDeletingId(null)
    }
  }

  const inviteCollaborator = async (event, project) => {
    event.preventDefault()
    const email = inviteEmails[project.id]?.trim()
    if (!email) return
    setInviteMessages((current) => ({ ...current, [project.id]: '' }))
    try {
      await api.post(`/api/projects/${project.id}/collaborators`, { email })
      setInviteEmails((current) => ({ ...current, [project.id]: '' }))
      setInviteMessages((current) => ({ ...current, [project.id]: 'Collaborator added.' }))
      await loadCollaborators(project.id)
    } catch (requestError) {
      setInviteMessages((current) => ({
        ...current,
        [project.id]: requestError.response?.data?.detail || requestError.response?.data?.message || 'Could not add collaborator.',
      }))
    }
  }

  const loadCollaborators = async (projectId) => {
    setCollaboratorsLoading((current) => ({ ...current, [projectId]: true }))
    setCollaboratorMessages((current) => ({ ...current, [projectId]: '' }))
    try {
      const response = await api.get(`/api/projects/${projectId}/collaborators`)
      setCollaborators((current) => ({ ...current, [projectId]: response.data }))
    } catch (requestError) {
      setCollaboratorMessages((current) => ({
        ...current,
        [projectId]: requestError.response?.data?.detail || requestError.response?.data?.message || 'Could not load collaborators.',
      }))
    } finally {
      setCollaboratorsLoading((current) => ({ ...current, [projectId]: false }))
    }
  }

  const removeCollaborator = async (project, collaborator) => {
    setCollaboratorMessages((current) => ({ ...current, [project.id]: '' }))
    try {
      await api.delete(`/api/projects/${project.id}/collaborators/${collaborator.id}`)
      setCollaborators((current) => ({
        ...current,
        [project.id]: (current[project.id] || []).filter((item) => item.id !== collaborator.id),
      }))
    } catch (requestError) {
      setCollaboratorMessages((current) => ({
        ...current,
        [project.id]: requestError.response?.data?.detail || requestError.response?.data?.message || 'Could not remove collaborator.',
      }))
    }
  }

  const renderProjectCard = (project, isOwned) => (
    <article className="my-project-card" key={project.id}>
      <div className="my-project-card-top">
        <span className="my-project-icon" aria-hidden="true">⌘</span>
        <span className={`my-project-status my-project-status-${project.status?.toLowerCase() || 'unknown'}`}>
          {project.status || 'UNKNOWN'}
        </span>
      </div>
      <Link className="my-project-card-link" to={`/playground/${project.id}`}>
        <h2>{project.name}</h2>
        <p>{project.appType || 'Project'}</p>
        {!isOwned && <p className="my-project-owner">Shared by {project.ownerName || 'a CodeForge user'}</p>}
        <span className="my-project-open">Open project <span>→</span></span>
      </Link>
      <button
        className="my-project-download"
        type="button"
        disabled={project.status !== 'READY' || downloadingId === project.id}
        onClick={(event) => downloadProject(event, project)}
      >
        {downloadingId === project.id ? 'Preparing download…' : 'Download ZIP'}
      </button>
      {isOwned && (
        <>
          <button
            className="my-project-delete"
            type="button"
            disabled={project.status === 'CREATING' || deletingId === project.id}
            title={project.status === 'CREATING' ? 'Project provisioning is still in progress' : undefined}
            onClick={() => deleteProject(project)}
          >
            {deletingId === project.id ? 'Deleting project…' : 'Delete project'}
          </button>
          <button
            className="my-project-invite-toggle"
            type="button"
            aria-expanded={Object.hasOwn(collaborators, project.id) || collaboratorsLoading[project.id]}
            onClick={() => {
              if (Object.hasOwn(collaborators, project.id)) {
                setCollaborators((current) => {
                  const next = { ...current }
                  delete next[project.id]
                  return next
                })
              } else {
                loadCollaborators(project.id)
              }
            }}
          >
            {Object.hasOwn(collaborators, project.id) || collaboratorsLoading[project.id] ? 'Hide collaborators' : 'Manage collaborators'}
          </button>
          {(Object.hasOwn(collaborators, project.id) || collaboratorsLoading[project.id]) && (
            <div className="my-project-collaborators" aria-label="Project collaborators">
              <h3>Collaborators</h3>
              {collaboratorsLoading[project.id] ? <p>Loading collaborators...</p> : collaborators[project.id]?.length ? (
                <ul>
                  {collaborators[project.id].map((collaborator) => (
                    <li key={collaborator.id}>
                      <span>{collaborator.email}</span>
                      <button type="button" onClick={() => removeCollaborator(project, collaborator)} aria-label={`Remove ${collaborator.email}`}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p>No collaborators yet.</p>}
              {collaboratorMessages[project.id] && <p className="my-project-collaborator-error" role="alert">{collaboratorMessages[project.id]}</p>}
            </div>
          )}
          <button
            className="my-project-invite-toggle"
            type="button"
            onClick={() => setInviteProjectId(inviteProjectId === project.id ? null : project.id)}
          >
            {inviteProjectId === project.id ? 'Close collaborator form' : 'Add collaborator'}
          </button>
          {inviteProjectId === project.id && (
            <form className="my-project-invite-form" onSubmit={(event) => inviteCollaborator(event, project)}>
              <label htmlFor={`collaborator-email-${project.id}`}>Collaborator email</label>
              <input
                id={`collaborator-email-${project.id}`}
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={inviteEmails[project.id] || ''}
                onChange={(event) => setInviteEmails((current) => ({ ...current, [project.id]: event.target.value }))}
                required
              />
              <button type="submit">Add to project</button>
              {inviteMessages[project.id] && <p role="status">{inviteMessages[project.id]}</p>}
              <small>The person must already have a CodeForge account.</small>
            </form>
          )}
        </>
      )}
    </article>
  )

  return (
    <main className="my-projects-page">
      <header className="my-projects-header">
        <Link className="my-projects-brand" to="/">
          <span>⌘</span> CodeForge
        </Link>
        <nav aria-label="Project navigation">
          <Link to="/">Home</Link>
          <Link className="my-projects-create" to="/create">Create project <span>↗</span></Link>
        </nav>
      </header>

      <section className="my-projects-content">
        <div className="my-projects-title">
          <div>
            <p className="my-projects-eyebrow">YOUR WORKSPACE</p>
            <h1>My Projects</h1>
            <p className="my-projects-subtitle">Open a project to continue building.</p>
          </div>
          <Link className="my-projects-create my-projects-create-primary" to="/create">
            New project <span>↗</span>
          </Link>
        </div>

        {loading ? (
          <p className="my-projects-message" role="status">Loading your projects...</p>
        ) : error ? (
          <div className="my-projects-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={retryLoading}>Try again</button>
          </div>
        ) : projects.length === 0 && sharedProjects.length === 0 ? (
          <div className="my-projects-empty">
            <h2>No projects yet</h2>
            <p>Create a project or ask a teammate to share one with you.</p>
            <Link className="my-projects-create my-projects-create-primary" to="/create">
              Create your first project <span>↗</span>
            </Link>
          </div>
        ) : (
          <>
            {downloadError && <p className="my-projects-download-error" role="alert">{downloadError}</p>}
            {projectActionError && <p className="my-projects-download-error" role="alert">{projectActionError}</p>}
            <section className="my-project-section" aria-labelledby="owned-projects-heading">
              <h2 id="owned-projects-heading">My Projects</h2>
              {projects.length > 0 ? (
                <div className="my-projects-grid">{projects.map((project) => renderProjectCard(project, true))}</div>
              ) : <p className="my-projects-section-empty">You don’t own any projects yet.</p>}
            </section>
            <section className="my-project-section" aria-labelledby="shared-projects-heading">
              <h2 id="shared-projects-heading">Shared with Me</h2>
              {sharedProjects.length > 0 ? (
                <div className="my-projects-grid">{sharedProjects.map((project) => renderProjectCard(project, false))}</div>
              ) : <p className="my-projects-section-empty">Projects you collaborate on will appear here.</p>}
            </section>
          </>
        )}
      </section>
    </main>
  )
}

export default MyProjectsPage
