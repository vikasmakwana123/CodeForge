import { useSyncExternalStore } from 'react'

// Tab-memory only: this module intentionally never writes secrets to browser storage.
let apiKeys = { openai: '', groq: '', claude: '', gemini: '' }
const listeners = new Set()

function notify() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getApiKeySnapshot(provider) {
  return apiKeys[provider] || ''
}

export function setAgentApiKey(provider, value) {
  if (!Object.hasOwn(apiKeys, provider)) return
  if (apiKeys[provider] === value) return
  apiKeys = { ...apiKeys, [provider]: value }
  notify()
}

export function useAgentApiKey(provider) {
  return useSyncExternalStore(
    subscribe,
    () => getApiKeySnapshot(provider),
    () => '',
  )
}

function clearAgentApiKeys() {
  if (!Object.values(apiKeys).some(Boolean)) return
  apiKeys = { openai: '', groq: '', claude: '', gemini: '' }
  notify()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', clearAgentApiKeys)
}
