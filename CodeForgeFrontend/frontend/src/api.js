import axios from 'axios'
import { useSyncExternalStore } from 'react'

const TOKEN_KEY = 'codeforge.accessToken'
const AUTH_CHANGE_EVENT = 'codeforge-auth-change'

const api = axios.create()

function subscribeToAuthChanges(callback) {
  let timeout = null
  const scheduleExpiry = () => {
    if (timeout !== null) window.clearTimeout(timeout)
    const expiresAt = getTokenExpiry(localStorage.getItem(TOKEN_KEY))
    if (!expiresAt) return
    timeout = window.setTimeout(() => {
      if (expiresAt <= Date.now()) {
        localStorage.removeItem(TOKEN_KEY)
        notifyAuthChanged()
      } else {
        scheduleExpiry()
      }
    }, Math.max(0, Math.min(expiresAt - Date.now(), 2_147_000_000)))
  }
  const handleAuthChange = () => {
    scheduleExpiry()
    callback()
  }
  window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange)
  window.addEventListener('storage', handleAuthChange)
  scheduleExpiry()
  return () => {
    if (timeout !== null) window.clearTimeout(timeout)
    window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange)
    window.removeEventListener('storage', handleAuthChange)
  }
}

function getTokenExpiry(token) {
  if (!token) return null
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(window.atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')))
    return Number.isFinite(claims.exp) ? claims.exp * 1000 : null
  } catch {
    return null
  }
}

function getAuthSnapshot() {
  const token = localStorage.getItem(TOKEN_KEY)
  const expiresAt = getTokenExpiry(token)
  return Boolean(token && expiresAt && expiresAt > Date.now())
}

export function useAuthStatus() {
  return useSyncExternalStore(subscribeToAuthChanges, getAuthSnapshot, () => false)
}

function notifyAuthChanged() {
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  const expiresAt = getTokenExpiry(token)
  if (token && expiresAt && expiresAt > Date.now()) {
    config.headers.Authorization = `Bearer ${token}`
  } else if (token) {
    clearAccessToken()
    delete config.headers.Authorization
  }
  return config
})

api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.status === 401 && localStorage.getItem(TOKEN_KEY)) {
    clearAccessToken()
  }
  return Promise.reject(error)
})

export function saveAccessToken(token) {
  localStorage.setItem(TOKEN_KEY, token)
  notifyAuthChanged()
}

export function getAccessToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function clearAccessToken() {
  localStorage.removeItem(TOKEN_KEY)
  notifyAuthChanged()
}

export default api
