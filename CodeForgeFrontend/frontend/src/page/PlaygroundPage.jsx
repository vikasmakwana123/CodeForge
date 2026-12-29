import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import api, { getAccessToken, useAuthStatus } from '../api'
import Editor from '@monaco-editor/react'
import { Client } from '@stomp/stompjs'
import { FaCss3Alt, FaArrowDown } from 'react-icons/fa'
import { FiFile, FiFolder, FiFolder as FiFolderOpen } from 'react-icons/fi'
import { SiJavascript, SiJson } from 'react-icons/si'
import { Link, Navigate, useParams } from 'react-router-dom'
import SockJS from 'sockjs-client'
import './PlaygroundPage.css'
import Terminal from '../components/Terminal'
import AgentChatPanel from '../components/AgentChatPanel'
import { VscNewFile ,VscNewFolder } from "react-icons/vsc";
import { FaRegFolder } from "react-icons/fa";

const demoFiles = [
  { name: 'src', isDirectory: true, children: [{ name: 'App.jsx', isDirectory: false }, { name: 'main.jsx', isDirectory: false }, { name: 'index.css', isDirectory: false }] },
  { name: 'public', isDirectory: true, children: [{ name: 'favicon.svg', isDirectory: false }] },
  { name: 'package.json', isDirectory: false },
  { name: 'README.md', isDirectory: false },
]

const demoContent = {
  'App.jsx': "import './index.css'\n\nfunction App() {\n  return (\n    <main className=\"app\">\n      <h1>Build something brilliant.</h1>\n      <p>Your CodeForge workspace is ready.</p>\n    </main>\n  )\n}\n\nexport default App\n",
  'main.jsx': "import { StrictMode } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport App from './App.jsx'\n\ncreateRoot(document.getElementById('root')).render(\n  <StrictMode><App /></StrictMode>,\n)\n",
  'index.css': 'body {\n  margin: 0;\n  font-family: sans-serif;\n  background: #080a0d;\n  color: #f1f3f5;\n}\n',
  'package.json': '{\n  "name": "codeforge-project",\n  "private": true,\n  "scripts": {\n    "dev": "vite"\n  }\n}\n',
  'README.md': '# CodeForge project\n\nA new project created in your cloud workspace.\n',
  'favicon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#63b5ff"/></svg>\n',
}

function isImageFile(fileName) {
  return /\.(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(fileName)
}

function flattenFiles(nodes, parent = '') {
  return nodes.flatMap((node) => {
    const path = parent ? `${parent}/${node.name}` : node.name
    return node.isDirectory ? flattenFiles(node.children || [], path) : [{ name: node.name, path }]
  })
}

function sortTree(nodes) {
  return [...nodes].sort((first, second) => {
    if (first.isDirectory !== second.isDirectory) return first.isDirectory ? -1 : 1
    return first.name.localeCompare(second.name)
  }).map((node) => node.isDirectory ? { ...node, children: sortTree(node.children || []) } : node)
}

function getFileIcon(fileName) {
  if (fileName.endsWith('.jsx') || fileName.endsWith('.js')) return <SiJavascript />
  if (fileName.endsWith('.css')) return <FaCss3Alt />
  if (fileName.endsWith('.json')) return <SiJson />
  return <FiFile />
}

function TreeNode({ node, path = '', onOpen, activePath, selectedPath, onSelect }) {
  const [expanded, setExpanded] = useState(true)
  const nodePath = path ? `${path}/${node.name}` : node.name
  if (node.isDirectory) {
    return <div className="tree-group"><button className={`tree-row folder-row ${selectedPath === nodePath ? 'selected-path' : ''}`} onClick={() => { onSelect(nodePath); setExpanded((value) => !value) }}><span className="tree-chevron">{expanded ? '⌄' : '›'}</span><span className="tree-icon folder-icon">{expanded ? <FiFolderOpen /> : <FiFolder />}</span><span>{node.name}</span></button>{expanded && <div className="tree-children">{sortTree(node.children || []).map((child) => <TreeNode key={`${nodePath}/${child.name}`} node={child} path={nodePath} onOpen={onOpen} activePath={activePath} selectedPath={selectedPath} onSelect={onSelect} />)}</div>}</div>
  }
  return <button className={`tree-row file-row ${activePath === nodePath ? 'active-file' : ''} ${selectedPath === nodePath ? 'selected-path' : ''}`} onDoubleClick={() => onOpen(node, nodePath)} onClick={() => { onSelect(nodePath); onOpen(node, nodePath) }}><span className="tree-chevron" /><span className="tree-icon file-icon">{getFileIcon(node.name)}</span><span>{node.name}</span></button>
}

function PlaygroundPage() {
  const { projectId } = useParams()
  const isAuthenticated = useAuthStatus()
  const [tree, setTree] = useState(sortTree(demoFiles))
  const [treeStatus, setTreeStatus] = useState(projectId ? 'Loading project tree...' : 'Demo workspace')
  const [openFiles, setOpenFiles] = useState([])
  const [activePath, setActivePath] = useState('src/App.jsx')
  const [content, setContent] = useState(demoContent['App.jsx'])
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [saved, setSaved] = useState(true)
  const [fileLoadError, setFileLoadError] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [selectedPath, setSelectedPath] = useState('')
  const [connectionStatus, setConnectionStatus] = useState(projectId ? 'CONNECTING' : 'LOCAL')
  const [projectDetails, setProjectDetails] = useState({ projectId: null, name: '' })
  const [preview, setPreview] = useState({ projectId: null, hostPort: null, status: 'loading' })
  const [isSaving, setIsSaving] = useState(false)
  const [isTerminalOpen, setIsTerminalOpen] = useState(false)
  const [isAgentChatOpen, setIsAgentChatOpen] = useState(false)
  const [isStartingPreview, setIsStartingPreview] = useState(false)
  const [remoteUpdate, setRemoteUpdate] = useState(null)
  const [terminalHeight, setTerminalHeight] = useState(200)
  const monacoWrapRef = useRef(null)
  const terminalResizeRef = useRef(null)
  const fileTreeRefreshTimeoutRef = useRef(null)
  const activePathRef = useRef(activePath)
  const contentRef = useRef(content)
  const savedRef = useRef(saved)
  activePathRef.current = activePath
  contentRef.current = content
  savedRef.current = saved

  const getMaxTerminalHeight = () => Math.max(
    100,
    (monacoWrapRef.current?.clientHeight || window.innerHeight) - 146,
  )

  const startTerminalResize = (event) => {
    event.preventDefault()
    terminalResizeRef.current = { y: event.clientY, height: terminalHeight }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const resizeTerminal = (event) => {
    if (!terminalResizeRef.current) return
    const drag = terminalResizeRef.current
    const nextHeight = drag.height - (event.clientY - drag.y)
    setTerminalHeight(Math.min(getMaxTerminalHeight(), Math.max(100, nextHeight)))
  }

  const stopTerminalResize = () => {
    terminalResizeRef.current = null
  }

  const handleTerminalResizeKeyDown = (event) => {
    const adjustment = event.key === 'ArrowUp' ? 16 : event.key === 'ArrowDown' ? -16 : 0
    if (!adjustment) return
    event.preventDefault()
    setTerminalHeight((height) => Math.min(
      getMaxTerminalHeight(),
      Math.max(100, height + adjustment),
    ))
  }

  useEffect(() => {
    if (!projectId) return undefined

    let active = true
    let timeoutId
    const loadPreview = async () => {
      try {
        const response = await api.get(`/api/projects/${projectId}`)
        if (!active) return

        const { hostPort, name, status } = response.data
        if (typeof name === 'string') setProjectDetails({ projectId, name })
        if (Number.isInteger(hostPort)) {
          setPreview({ projectId, hostPort, status: 'ready' })
          return
        }
        if (status === 'FAILED') {
          setPreview({ projectId, hostPort: null, status: 'failed' })
          return
        }

        setPreview({ projectId, hostPort: null, status: 'starting' })
        timeoutId = window.setTimeout(loadPreview, 1500)
      } catch {
        if (active) setPreview({ projectId, hostPort: null, status: 'unavailable' })
      }
    }

    void loadPreview()
    return () => {
      active = false
      window.clearTimeout(timeoutId)
    }
  }, [projectId])

  useEffect(() => () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl)
  }, [imagePreviewUrl])

  const refreshTree = useCallback(async () => {
    if (!projectId) return
    const response = await api.get(`/api/projects/${projectId}/tree`)
    setTree(sortTree(response.data.children || []))
    setTreeStatus('Connected workspace')
  }, [projectId])

  const loadInitialFile = (nextTree) => {
    const availableFiles = flattenFiles(nextTree)
    const firstFile = availableFiles.find((file) => file.name === 'App.jsx')
      || availableFiles.find((file) => /\.(jsx?|tsx?|css)$/.test(file.name))
      || availableFiles[0]
    if (!firstFile) return Promise.resolve()
    setActivePath(firstFile.path)
    setSelectedPath(firstFile.path)
    return api.get('/api/files', { params: { projectId, path: firstFile.path } }).then((fileResponse) => {
      setContent(fileResponse.data?.content ?? fileResponse.data ?? '')
      setSaved(true)
    })
  }

  useEffect(() => {
    if (!projectId) return
    api.get(`/api/projects/${projectId}/tree`).then((response) => {
      const nextTree = sortTree(response.data.children || [])
      setTree(nextTree)
      setTreeStatus('Connected workspace')
      return loadInitialFile(nextTree)
    }).catch(() => setTreeStatus('Tree unavailable · demo files loaded'))
  }, [projectId])

  useEffect(() => {
    if (!projectId) return undefined
    const client = new Client({
      webSocketFactory: () => new SockJS('/api'),
      connectHeaders: { Authorization: `Bearer ${getAccessToken() || ''}` },
      reconnectDelay: 0,
      connectionTimeout: 5000,
      onConnect: () => {
        setConnectionStatus('LIVE')
        client.subscribe('/user/queue/files', (message) => {
          const event = JSON.parse(message.body)
          if (event.projectId === projectId) {
            window.clearTimeout(fileTreeRefreshTimeoutRef.current)
            fileTreeRefreshTimeoutRef.current = window.setTimeout(() => {
              refreshTree().catch(() => setTreeStatus('Could not refresh project tree'))
            }, 300)

            if (event.type === 'ENTRY_MODIFY' && event.path === activePathRef.current) {
              api.get('/api/files', { params: { projectId, path: event.path } })
                .then((response) => {
                  const latestContent = response.data?.content ?? response.data ?? ''
                  if (activePathRef.current !== event.path) return
                  if (latestContent === contentRef.current || savedRef.current) {
                    setContent(latestContent)
                    setSaved(true)
                    setRemoteUpdate(null)
                  } else {
                    setRemoteUpdate({ path: event.path, content: latestContent })
                  }
                })
                .catch(() => {})
            }
          }
        })
      },
      onDisconnect: () => setConnectionStatus('OFFLINE'),
      onWebSocketClose: () => {
        setConnectionStatus('OFFLINE')
        client.deactivate()
      },
      onWebSocketError: () => {
        setConnectionStatus('OFFLINE')
        client.deactivate()
      },
      onStompError: () => {
        setConnectionStatus('OFFLINE')
        client.deactivate()
      },
    })
    client.activate()
    return () => {
      window.clearTimeout(fileTreeRefreshTimeoutRef.current)
      void client.deactivate()
    }
  }, [projectId, refreshTree])

  const files = useMemo(() => flattenFiles(tree), [tree])
  const activeFile = files.find((file) => file.path === activePath) || { name: activePath.split('/').pop(), path: activePath }
  const language = activeFile.name.endsWith('.jsx') ? 'javascript' : activeFile.name.endsWith('.css') ? 'css' : activeFile.name.endsWith('.json') ? 'json' : activeFile.name.endsWith('.md') ? 'markdown' : 'plaintext'
  const projectPreview = preview.projectId === projectId
    ? preview
    : { hostPort: null, status: 'loading' }
  const projectName = projectDetails.projectId === projectId ? projectDetails.name : ''
  const previewUrl = projectPreview.hostPort
    ? `${window.location.protocol}//${window.location.hostname}:${projectPreview.hostPort}/`
    : null

  const openFile = async (node, path) => {
    setFileLoadError(false)
    setStatusMessage('')
    setActivePath(path)
    setSelectedPath(path)
    setOpenFiles((current) => current.includes(path) ? current : [...current, path])
    setImagePreviewUrl('')
    if (!projectId) {
      if (isImageFile(node.name)) {
        setStatusMessage('Image preview requires a connected project.')
        return
      }
      setContent(demoContent[node.name] || `// ${path}\n`)
      setSaved(true)
      return
    }
    try {
      if (isImageFile(node.name)) {
        const response = await api.get('/api/files/content', {
          params: { projectId, path },
          responseType: 'blob',
        })
        setImagePreviewUrl(URL.createObjectURL(response.data))
        setContent('')
        setSaved(true)
        return
      }
      const response = await api.get('/api/files', { params: { projectId, path } })
      setContent(response.data?.content ?? response.data ?? '')
      setSaved(true)
    } catch (error) {
      setContent('')
      setSaved(true)
      setFileLoadError(true)
      setStatusMessage(`Could not read ${path}: ${error.response?.data?.error || error.message}`)
    }
  }

  const closeFile = (path) => {
    const remaining = openFiles.filter((file) => file !== path)
    setOpenFiles(remaining)
    if (path === activePath) {
      const next = remaining[remaining.length - 1]
      if (next) openFile({ name: next.split('/').pop() }, next)
    }
  }

  const saveFile = async () => {
    if (fileLoadError) return
    if (!projectId || !activePath || isImageFile(activePath)) return setSaved(true)
    setIsSaving(true)
    try {
      await api.put('/api/files', content, { params: { projectId, path: activePath }, headers: { 'Content-Type': 'text/plain' } })
      if (contentRef.current === content) setSaved(true)
    } catch (error) {
      setStatusMessage(error.response?.data?.error || error.message)
    } finally {
      setIsSaving(false)
    }
  }

  const [statusMessage, setStatusMessage] = useState('')

  const handleOpenPreview = async () => {
    if (!projectId || isStartingPreview) return
    setIsStartingPreview(true)
    setStatusMessage('Starting the project preview…')
    const previewWindow = window.open('about:blank', '_blank')
    if (previewWindow) {
      previewWindow.opener = null
      previewWindow.document.title = 'Starting CodeForge preview…'
      previewWindow.document.body.style.cssText = 'margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d11;color:#dce3e9;font:14px system-ui,sans-serif'
      previewWindow.document.body.textContent = 'Starting your project preview. This tab will open automatically when the server is ready.'
    }
    try {
      const response = await api.post(`/api/projects/${projectId}/preview`)
      const hostPort = response.data?.hostPort
      if (!Number.isInteger(hostPort)) throw new Error('The project preview did not return a port.')
      setPreview({ projectId, hostPort, status: 'ready' })
      setStatusMessage('Project preview is ready.')
      const url = `${window.location.protocol}//${window.location.hostname}:${hostPort}/`
      if (previewWindow && !previewWindow.closed) previewWindow.location.replace(url)
      else window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      if (previewWindow && !previewWindow.closed) previewWindow.close()
      setStatusMessage(error.response?.data?.detail || error.response?.data?.message || error.response?.data?.error || error.message || 'Could not start project preview.')
    } finally {
      setIsStartingPreview(false)
    }
  }

  useEffect(() => {
    if (saved || fileLoadError || !activePath) return undefined
    const saveTimer = setTimeout(() => saveFile(), 300)
    return () => clearTimeout(saveTimer)
  }, [content, activePath, projectId, saved, fileLoadError])

  if (projectId && !isAuthenticated) return <Navigate to="/login" replace />

  const createEntry = async (kind) => {
    if (!projectId) return setStatusMessage('Create actions require a project URL.')
    const name = window.prompt(`Name of new ${kind}:`)
    if (!name?.trim()) return
    const path = selectedPath ? `${selectedPath}/${name.trim()}` : name.trim()
    try {
      await api.post(`/api/files/${kind}`, null, { params: { projectId, path } })
      setStatusMessage(`${kind === 'file' ? 'File' : 'Folder'} created.`)
      await refreshTree()
    } catch (error) {
      setStatusMessage(error.response?.data?.error || error.message)
    }
  }

  const deleteEntry = async () => {
    if (!projectId || !selectedPath) return setStatusMessage('Select a project file or folder first.')
    if (!window.confirm(`Delete ${selectedPath}? This cannot be undone.`)) return
    try {
      await api.delete('/api/files', { params: { projectId, path: selectedPath } })
      setStatusMessage('Deleted successfully.')
      setSelectedPath('')
      await refreshTree()
    } catch (error) {
      setStatusMessage(error.response?.data?.error || error.message)
    }
  }

  return <main className="playground-page">
    <header className="playground-topbar">
      <button
        className="mobile-sidebar-toggle"
        onClick={() => setSidebarOpen((value) => !value)}
        aria-label="Toggle project explorer"
      >
        ☰
      </button>

      <Link className="playground-brand" to="/">
        <span>⌘</span> CodeForge
      </Link>

      <div className="workspace-name">
        <span className="live-dot" />
        {projectId
          ? `PROJECT / ${projectName || 'PROJECT'}`
          : "PLAYGROUND / LOCAL"}
      </div>

      <div className="playground-actions">
        {projectId && <button className="preview-button" onClick={handleOpenPreview} disabled={isStartingPreview}>
          {isStartingPreview ? 'Starting preview…' : previewUrl ? 'Open Preview ↗' : 'Start Preview ↗'}
        </button>}
        <span
          className={`save-label ${connectionStatus === "LIVE" ? "socket-live" : ""
            }`}
        >
          {projectId ? connectionStatus : "LOCAL"}
        </span>

        <span className="save-label">
          {fileLoadError ? "READ FAILED" : isSaving ? "SAVING" : saved ? "AUTO-SAVED" : "UNSAVED"}
        </span>

        <button
          className={`agent-chat-toggle ${isAgentChatOpen ? 'agent-chat-toggle-active' : ''}`}
          onClick={() => setIsAgentChatOpen((value) => !value)}
          aria-expanded={isAgentChatOpen}
          aria-controls="agent-chat-panel"
        >
          <span aria-hidden="true">✦</span> Agent Chat
        </button>

        <button
          className="save-button"
          onClick={saveFile}
          disabled={isSaving || fileLoadError}
        >
          Save now <span>⌘ S</span>
        </button>

        <Link className="exit-button" to="/">
          Exit
        </Link>
      </div>
    </header>

    <div className="editor-workspace">
      <aside
        className={`explorer ${sidebarOpen ? "explorer-open" : ""
          }`}
      >
        <div className="explorer-heading  flex items-center justify-between">
          <span className="">EXPLORER</span>

          <div className="explorer-actions ">
            <button
              onClick={() => createEntry("file")}
              aria-label="New file"
            >
              <VscNewFile />
            </button>

            <button
              onClick={() => createEntry("folder")}
              aria-label="New folder"
            >
              <VscNewFolder />
            </button>

            <button
              onClick={deleteEntry}
              aria-label="Delete selected path"
            >
              ⌫
            </button>
          </div>
        </div>

        <div className="project-root">
          <span className="tree-chevron">⌄</span>
          <span className="root-icon"><FaRegFolder /></span>

          <strong>
            {projectId ? projectName || "PROJECT FILES" : "CODEFORGE PROJECT"}
          </strong>
        </div>

        <div className="tree-list">
          {tree.map((node) => (
            <TreeNode
              key={node.name}
              node={node}
              onOpen={openFile}
              activePath={activePath}
              selectedPath={selectedPath}
              onSelect={setSelectedPath}
            />
          ))}
        </div>

        <div className="tree-status">
          <span className="status-pulse" />
          {treeStatus}

          {statusMessage && (
            <small>{statusMessage}</small>
          )}
        </div>
      </aside>

      <section className="editor-area">
        {remoteUpdate?.path === activePath && (
          <div className="remote-file-update" role="status">
            <span>A collaborator updated this file. Your unsaved edits are preserved.</span>
            <button
              type="button"
              onClick={() => {
                setContent(remoteUpdate.content)
                setSaved(true)
                setRemoteUpdate(null)
              }}
            >
              Load latest version
            </button>
            <button type="button" onClick={() => setRemoteUpdate(null)}>Keep mine</button>
          </div>
        )}
        <div className="editor-tabs">
          {openFiles.length === 0 && (
            <div className="empty-tab">
              Double-click a file to open it
            </div>
          )}

          {openFiles.map((path) => (
            <button
              className={`editor-tab ${activePath === path ? "active-tab" : ""
                }`}
              key={path}
              onClick={() =>
                openFile(
                  {
                    name: path.split("/").pop(),
                  },
                  path
                )
              }
            >
              <span className="tab-file-icon">
                {getFileIcon(path.split("/").pop())}
              </span>

              {path.split("/").pop()}

              <span
                className="tab-close"
                onClick={(event) => {
                  event.stopPropagation();
                  closeFile(path);
                }}
              >
                ×
              </span>
            </button>
          ))}
        </div>

        <div className="editor-breadcrumb">
          <span>src</span>
          <b>/</b>
          <span>{activeFile.name}</span>

          <span className="editor-language">
            {language.toUpperCase()}
          </span>
        </div>

        <div className="monaco-wrap" ref={monacoWrapRef}>

          <div
            className="monaco-editor-container"
          >
            {imagePreviewUrl ? (
              <div className="image-preview">
                <img src={imagePreviewUrl} alt={activeFile.name} />
              </div>
            ) : (
              <Editor
                height="100%"
                language={language}
                theme="vs-dark"
                value={content}
                onChange={(value) => {
                  setContent(value || "");
                  setSaved(false);
                }}
                options={{
                  readOnly: fileLoadError,
                  minimap: {
                    enabled: true,
                  },
                  fontSize: 14,
                  fontFamily: "DM Mono, monospace",
                  padding: {
                    top: 22,
                  },
                  smoothScrolling: true,
                  wordWrap: "on",
                  tabSize: 2,
                }}
              />
            )}
          </div>

          {isTerminalOpen ? (
            <>
              <div
                className="terminal-resize-handle"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize terminal"
                aria-valuenow={terminalHeight}
                aria-valuemin={100}
                tabIndex={0}
                onPointerDown={startTerminalResize}
                onPointerMove={resizeTerminal}
                onPointerUp={stopTerminalResize}
                onPointerCancel={stopTerminalResize}
                onKeyDown={handleTerminalResizeKeyDown}
              />
              <div
                className="terminal-container"
                style={{ height: `${terminalHeight}px`, flexBasis: `${terminalHeight}px` }}
              >
                <Terminal projectId={projectId} />

                <FaArrowDown
                  style={{
                    position: "absolute",
                    top: "5px",
                    right: "20px",
                    color: "gray",
                    fontSize: "20px",
                    cursor: "pointer",
                    zIndex: 10,
                    transform: "rotate(180deg)",
                  }}
                  onClick={() => setIsTerminalOpen(false)}
                />
              </div>
            </>
          ) : (
            <div
              className="terminal-closed"
              style={{
                height: "20px",
                position: "relative",
                backgroundColor: "#1e1e1e",
                borderTop: "1px solid #333",
              }}
            >
              <FaArrowDown
                style={{
                  color: "gray",
                  position: "absolute",
                  bottom: "2px",
                  left: "98%",
                  transform: "translateX(-50%)",
                  fontSize: "18px",
                  cursor: "pointer",
                }}
                onClick={() => setIsTerminalOpen(true)}
              />
            </div>
          )}
        </div>

        <footer className="editor-statusbar">
          <span>Ln 1, Col 1</span>
          <span>{language}</span>
          <span>UTF-8</span>
          <span>Spaces: 2</span>

          <span className="status-remote">
            {projectId ? connectionStatus : "LOCAL DEMO"}
          </span>
        </footer>
      </section>

      <AgentChatPanel
        projectId={projectId}
        isOpen={isAgentChatOpen}
        onClose={() => setIsAgentChatOpen(false)}
      />
    </div>
  </main>
}

export default PlaygroundPage
