import { useEffect, useMemo, useRef, useState } from 'react'
import { Client } from '@stomp/stompjs'
import { FitAddon } from '@xterm/addon-fit'
import { useXTerm } from 'react-xtermjs'
import SockJS from 'sockjs-client'
import '@xterm/xterm/css/xterm.css'
import { getAccessToken } from '../api'

const MAX_PENDING_INPUT_LENGTH = 16_384

function createConnectionId() {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID()

  const bytes = new Uint8Array(16)
  if (typeof cryptoApi?.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const Terminal = ({ projectId }) => {
  const sendRef = useRef(null)
  const connectionFailureRef = useRef(false)
  const terminalReadyRef = useRef(false)
  const terminalFailedRef = useRef(false)
  const pendingActionsRef = useRef([])
  const pendingInputLengthRef = useRef(0)
  const pendingInputOverflowRef = useRef(false)
  const [connectionId] = useState(createConnectionId)
  const options = useMemo(() => ({
    cursorBlink: true,
    cursorStyle: 'bar',
    fontSize: 14,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    theme: {
      background: '#0b1120',
      foreground: '#e2e8f0',
      cursor: '#7dd3fc',
      cursorAccent: '#ffffff',
      selectionBackground: 'rgba(125, 211, 252, 0.35)',
    },
  }), [])
  const { instance, ref } = useXTerm({
    options,
    listeners: {
      onData: (data) => {
        const interruptIndex = data.indexOf('\x03')
        if (interruptIndex === -1) {
          sendRef.current?.('INPUT', data)
          return
        }

        if (interruptIndex > 0) sendRef.current?.('INPUT', data.slice(0, interruptIndex))
        sendRef.current?.('INTERRUPT')
        if (interruptIndex < data.length - 1) {
          sendRef.current?.('INPUT', data.slice(interruptIndex + 1))
        }
      },
      onResize: ({ cols, rows }) => sendRef.current?.('RESIZE', null, cols, rows),
    },
  })

  useEffect(() => {
    if (!instance) return undefined

    terminalReadyRef.current = false
    terminalFailedRef.current = false
    pendingActionsRef.current = []
    pendingInputLengthRef.current = 0
    pendingInputOverflowRef.current = false

    const fitAddon = new FitAddon()
    instance.loadAddon(fitAddon)
    fitAddon.fit()
    const resizeObserver = new ResizeObserver(() => fitAddon.fit())
    if (ref.current) resizeObserver.observe(ref.current)
    const handleWindowResize = () => fitAddon.fit()
    window.addEventListener('resize', handleWindowResize)

    if (!projectId) {
      instance.writeln('Open a saved project to use its terminal.')
      return () => {
        resizeObserver.disconnect()
        fitAddon.dispose()
        window.removeEventListener('resize', handleWindowResize)
      }
    }

    instance.writeln('Connecting to project terminal...')
    const client = new Client({
      webSocketFactory: () => new SockJS('/api'),
      connectHeaders: { Authorization: `Bearer ${getAccessToken() || ''}` },
      reconnectDelay: 2000,
      connectionTimeout: 10000,
      onConnect: () => {
        connectionFailureRef.current = false
        terminalFailedRef.current = false
        terminalReadyRef.current = false
        const publish = (action, data, columns, rows) => client.publish({
          destination: '/app/terminal',
          body: JSON.stringify({ action, projectId, connectionId, data, columns, rows }),
        })
        sendRef.current = (action, data, columns, rows) => {
          if (action === 'OPEN') {
            publish(action, data, columns, rows)
            return
          }
          if (terminalFailedRef.current) return
          if (!terminalReadyRef.current) {
            if (action === 'RESIZE') return
            if (action === 'INPUT') {
              const remainingInputLength = MAX_PENDING_INPUT_LENGTH - pendingInputLengthRef.current
              if (data.length > remainingInputLength) {
                if (!pendingInputOverflowRef.current) {
                  pendingInputOverflowRef.current = true
                  instance.writeln('\r\n[CodeForge] Terminal is still starting; additional input was not queued.\r\n')
                }
                return
              }
              if (pendingActionsRef.current.length === 0) {
                instance.writeln('\r\n[CodeForge] Terminal is starting; input will be sent when it connects.\r\n')
              }

              const lastPendingAction = pendingActionsRef.current[pendingActionsRef.current.length - 1]
              if (lastPendingAction?.action === 'INPUT') {
                lastPendingAction.data += data
              } else {
                pendingActionsRef.current.push({ action, data })
              }
              pendingInputLengthRef.current += data.length
            } else if (action === 'INTERRUPT') {
              pendingActionsRef.current.push({ action })
            }
            return
          }
          publish(action, data, columns, rows)
        }
        client.subscribe(`/user/queue/terminal/${connectionId}`, (message) => {
          const event = JSON.parse(message.body)
          const isReadyEvent = event.type === 'READY'
            || (event.type === 'STATUS' && event.data?.trim() === 'Terminal connected.')
          if (isReadyEvent) {
            terminalReadyRef.current = true
            instance.write(event.data || '')
            pendingActionsRef.current.forEach(({ action, data }) => publish(action, data))
            pendingActionsRef.current = []
            pendingInputLengthRef.current = 0
            pendingInputOverflowRef.current = false
            publish('RESIZE', null, instance.cols, instance.rows)
          } else if (event.type === 'OUTPUT' || event.type === 'STATUS') {
            instance.write(event.data || '')
          } else if (event.type === 'ERROR') {
            terminalFailedRef.current = true
            pendingActionsRef.current = []
            pendingInputLengthRef.current = 0
            instance.writeln(`\r\n[CodeForge] ${event.error || 'Terminal error'}\r\n`)
          } else if (event.type === 'EXITED') {
            instance.write(event.data || '\r\nTerminal process ended.\r\n')
          }
        })
        sendRef.current('OPEN', null, instance.cols, instance.rows)
        instance.focus()
      },
      onStompError: (frame) => {
        client.reconnectDelay = 0
        if (connectionFailureRef.current) return
        connectionFailureRef.current = true
        terminalFailedRef.current = true
        pendingActionsRef.current = []
        pendingInputLengthRef.current = 0
        const detail = Array.from(
          frame.headers?.message || frame.body || 'The server rejected the terminal connection.',
        )
          .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
          .join('')
          .slice(0, 300)
        instance.writeln(`\r\n[CodeForge] Terminal connection rejected: ${detail}\r\n`)
        void client.deactivate()
      },
      onWebSocketError: () => {
        if (connectionFailureRef.current) return
        connectionFailureRef.current = true
        terminalFailedRef.current = true
        pendingActionsRef.current = []
        pendingInputLengthRef.current = 0
        instance.writeln('\r\n[CodeForge] Could not reach the terminal service.\r\n')
      },
      onWebSocketClose: () => {
        if (connectionFailureRef.current) return
        connectionFailureRef.current = true
        terminalFailedRef.current = true
        pendingActionsRef.current = []
        pendingInputLengthRef.current = 0
        instance.writeln('\r\n[CodeForge] Terminal connection closed.\r\n')
      },
    })

    client.activate()

    return () => {
      sendRef.current = null
      terminalReadyRef.current = false
      terminalFailedRef.current = true
      pendingActionsRef.current = []
      pendingInputLengthRef.current = 0
      void client.deactivate()
      resizeObserver.disconnect()
      fitAddon.dispose()
      window.removeEventListener('resize', handleWindowResize)
    }
  }, [connectionId, instance, projectId, ref])

  useEffect(() => {
    if (!ref.current) return undefined

    const focusTarget = ref.current
    const handleFocus = () => focusTarget.classList.add('terminal-shell--focused')
    const handleBlur = () => focusTarget.classList.remove('terminal-shell--focused')

    focusTarget.addEventListener('focusin', handleFocus)
    focusTarget.addEventListener('focusout', handleBlur)
    return () => {
      focusTarget.removeEventListener('focusin', handleFocus)
      focusTarget.removeEventListener('focusout', handleBlur)
    }
  }, [ref])

  return (
    <>
      <style>{`
        .terminal-shell {
          width: 100%;
          height: 100%;
          background: #0b1120;
          overflow: hidden;
        }

        .terminal-shell .xterm {
          height: 100%;
        }

        .terminal-shell .xterm-viewport {
          background: #0b1120 !important;
          scrollbar-color: rgba(148, 163, 184, 0.7) rgba(15, 23, 42, 0.5);
        }

        .terminal-shell .xterm-viewport::-webkit-scrollbar {
          width: 10px;
          height: 10px;
        }

        .terminal-shell .xterm-viewport::-webkit-scrollbar-track {
          background: rgba(15, 23, 42, 0.7);
        }

        .terminal-shell .xterm-viewport::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.7);
          border-radius: 999px;
          border: 2px solid rgba(15, 23, 42, 0.8);
        }

        .terminal-shell .xterm-viewport::-webkit-scrollbar-thumb:hover {
          background: rgba(148, 163, 184, 0.9);
        }

        .terminal-shell .xterm .xterm-cursor {
          border-left: 5px solid #7dd3fc !important;
          background: rgba(125, 211, 252, 0.18) !important;
          width: 5px !important;
          margin-left: 5px !important;
        }

        .terminal-shell--focused .xterm .xterm-cursor {
          border-left-color: #ffffff !important;
          background: rgba(255, 255, 255, 0.2) !important;
        }
      `}</style>
      <div ref={ref} className="terminal-shell" />
    </>
  )
}

export default Terminal
