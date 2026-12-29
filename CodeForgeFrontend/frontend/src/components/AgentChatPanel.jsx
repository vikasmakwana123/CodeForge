import { useEffect, useRef, useState } from 'react'
import { FiMessageSquare, FiPlus, FiSend, FiX } from 'react-icons/fi'
import api from '../api'
import { setAgentApiKey, useAgentApiKey } from '../store/agentSecretsStore'
import './AgentChatPanel.css'

const providerLabels = {
  openai: 'OpenAI',
  groq: 'Groq',
  claude: 'Claude',
  gemini: 'Gemini',
  ollama: 'Local Ollama',
}

function createSessionId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function AgentChatPanel({ projectId, isOpen, onClose }) {
  const [agentName, setAgentName] = useState('openai')
  const [modelId, setModelId] = useState('')
  const userApiKey = useAgentApiKey(agentName)
  const [availableModels, setAvailableModels] = useState([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState('')
  const [modelsRefreshToken, setModelsRefreshToken] = useState(0)
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState([])
  const [sessionId, setSessionId] = useState(createSessionId)
  const [isSending, setIsSending] = useState(false)
  const [waitSeconds, setWaitSeconds] = useState(0)
  const [error, setError] = useState('')
  const messagesEndRef = useRef(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSending])

  useEffect(() => {
    if (!isSending) return undefined
    const interval = window.setInterval(() => setWaitSeconds((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(interval)
  }, [isSending])

  useEffect(() => {
    if (!isOpen) return undefined
    if (agentName !== 'ollama' && !userApiKey.trim()) {
      setAvailableModels([])
      setModelId('')
      setModelsError('Enter your provider API key to load its available models.')
      return undefined
    }
    let active = true
    setModelsLoading(true)
    setModelsError('')
    const modelRequest = agentName === 'ollama'
      ? api.get('/api/ai/ollama/models')
      : api.get('/api/ai/models', {
        params: { provider: agentName },
        headers: { 'X-Provider-Api-Key': userApiKey.trim() },
      })
    modelRequest
      .then((response) => {
        if (!active) return
        const availableModels = Array.isArray(response.data) ? response.data : []
        setAvailableModels(availableModels)
        setModelId((current) => availableModels.includes(current) ? current : availableModels[0] || '')
      })
      .catch((requestError) => {
        if (!active) return
        setAvailableModels([])
        setModelId('')
        setModelsError(requestError.response?.data?.detail || requestError.response?.data?.message || `Could not load ${providerLabels[agentName]} models. Check the API key and try again.`)
      })
      .finally(() => {
        if (active) setModelsLoading(false)
      })
    return () => { active = false }
  }, [agentName, isOpen, modelsRefreshToken, userApiKey])

  const startNewChat = () => {
    setSessionId(createSessionId())
    setMessages([])
    setError('')
  }

  const sendMessage = async (event) => {
    event.preventDefault()
    const userMessage = message.trim()
    if (!userMessage || isSending) return
    if (!projectId) {
      setError('Open a project workspace to chat with the agent.')
      return
    }
    if (agentName !== 'ollama' && !userApiKey.trim()) {
      setError(`Add your ${providerLabels[agentName]} API key to send a message.`)
      return
    }
    if (!availableModels.includes(modelId)) {
      setError(`Load and select a model available to your ${providerLabels[agentName]} account.`)
      return
    }

    setError('')
    setMessage('')
    setWaitSeconds(0)
    setMessages((current) => [...current, { role: 'user', content: userMessage }])
    setIsSending(true)
    try {
      const response = await api.post('/api/ai/chat', {
        userMessage,
        sessionId,
        projectId,
        agentName,
        modelId: agentName === 'ollama' ? null : modelId,
        modelName: agentName === 'ollama' ? modelId : null,
        userApiKey: agentName === 'ollama' ? null : userApiKey.trim(),
      })
      setMessages((current) => [...current, {
        role: 'assistant',
        content: typeof response.data === 'string' ? response.data : String(response.data?.message || response.data || ''),
      }])
    } catch (requestError) {
      setError(requestError.response?.data?.detail || requestError.response?.data?.message || requestError.response?.data?.error || requestError.message || 'Could not reach the agent.')
    } finally {
      setIsSending(false)
    }
  }

  return <aside
    id="agent-chat-panel"
    className={`agent-chat-panel ${isOpen ? 'agent-chat-panel-open' : ''}`}
    aria-label="Agent chat"
    aria-hidden={!isOpen}
    inert={!isOpen}
  >
    <div className="agent-chat-header">
      <div className="agent-chat-heading"><span className="agent-chat-mark">✦</span><div><strong>Agent</strong><small>{projectId ? 'Project assistant' : 'Project required'}</small></div></div>
      <div className="agent-chat-header-actions">
        <button type="button" onClick={startNewChat} aria-label="Start new chat" title="New chat"><FiPlus /></button>
        <button type="button" onClick={onClose} aria-label="Close agent chat"><FiX /></button>
      </div>
    </div>

    <div className="agent-chat-settings">
      <label>Provider
        <select value={agentName} onChange={(event) => {
          const nextAgent = event.target.value
          setAgentName(nextAgent)
          setModelId('')
        }}>
          <option value="openai">OpenAI</option>
          <option value="groq">Groq</option>
          <option value="claude">Claude</option>
          <option value="gemini">Gemini</option>
          <option value="ollama">Local Ollama</option>
        </select>
      </label>
      <label>{agentName === 'ollama' ? 'Installed model' : 'Available model'}
        <select value={modelId} onChange={(event) => setModelId(event.target.value)} disabled={modelsLoading || availableModels.length === 0}>
          {availableModels.map((model) => <option key={model} value={model}>{model}</option>)}
          {!availableModels.length && <option value="">{modelsLoading ? 'Loading models…' : 'No models loaded'}</option>}
        </select>
      </label>
      {agentName === 'ollama' ? <div className="agent-key-label agent-ollama-controls">
        <span>{modelsError || (modelsLoading ? 'Loading local models…' : `${availableModels.length} model${availableModels.length === 1 ? '' : 's'} found on this Ollama server`)}</span>
        <button type="button" onClick={() => setModelsRefreshToken((value) => value + 1)} disabled={modelsLoading}>Refresh models</button>
      </div> : <label className="agent-key-label">{providerLabels[agentName]} API key
        <input type="password" value={userApiKey} onChange={(event) => setAgentApiKey(agentName, event.target.value)} placeholder={`Paste your ${providerLabels[agentName]} API key`} autoComplete="off" />
        <span className="agent-model-status" role="status">{modelsLoading ? 'Checking available models…' : modelsError || `${availableModels.length} model${availableModels.length === 1 ? '' : 's'} available for this key`}</span>
        <button className="agent-model-refresh" type="button" onClick={() => setModelsRefreshToken((value) => value + 1)} disabled={modelsLoading || !userApiKey.trim()}>Refresh models</button>
      </label>}
    </div>

    <div className="agent-chat-messages" aria-live="polite">
      {messages.length === 0 && <div className="agent-chat-empty"><span><FiMessageSquare /></span><strong>What are we building?</strong><p>Ask about your project or request a code change.</p></div>}
      {messages.map((entry, index) => <article className={`agent-chat-message agent-chat-message-${entry.role}`} key={`${sessionId}-${index}`}>
        <span>{entry.role === 'user' ? 'You' : 'Agent'}</span><p>{entry.content}</p>
      </article>)}
      {isSending && <article className="agent-chat-message agent-chat-message-assistant"><span>Agent</span><p className="agent-chat-thinking">{agentName === 'ollama' ? `Waiting for local Ollama… ${Math.floor(waitSeconds / 60)}:${String(waitSeconds % 60).padStart(2, '0')} elapsed. The request will return an error if Ollama times out.` : 'Thinking…'}</p></article>}
      <div ref={messagesEndRef} />
    </div>

    <div className="agent-chat-compose-area">
      {error && <p className="agent-chat-error" role="alert">{error}</p>}
      <form className="agent-chat-compose" onSubmit={sendMessage}>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder="Ask the agent anything…"
          aria-label="Message the agent"
          rows={3}
          disabled={isSending}
        />
        <div className="agent-chat-compose-footer"><span>Enter to send · Shift+Enter for newline</span><button type="submit" disabled={!message.trim() || isSending} aria-label="Send message"><FiSend /></button></div>
      </form>
    </div>
  </aside>
}

export default AgentChatPanel
