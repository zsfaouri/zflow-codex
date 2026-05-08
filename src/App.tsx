import { useState, useEffect, useRef, useCallback } from 'react'

// ── Types ────────────────────────────────────────────────────────────
interface Msg { role: 'user' | 'assistant'; content: string; action?: string | null }
type Panel = 'terminal' | 'preview'
type MobileView = 'chat' | Panel
type BuilderChoice = 'auto' | 'claude-code' | 'codex' | 'kimi' | 'gemma' | 'all'
interface BuilderStatus {
  id: string
  label: string
  installed: boolean
  ready?: boolean
  status?: 'ready' | 'missing' | 'warning' | 'failed'
  path?: string
  installHint?: string
  diagnostic?: string
  testedAt?: string
}
interface MemoryRecord { id: string; category: string; content: string; source: string; createdAt: string; pinned?: boolean }
interface AgentConfig {
  hasAnthropicApiKey: boolean
  requiresAccessToken: boolean
  kimiCommand: string
  kimiArgs: string
  gemmaModel: string
}

function isForceCommand(text: string) {
  return /^\/(?:force|fix|build)\b/i.test(text.trim())
}

function builderColor(status?: BuilderStatus['status']) {
  if (status === 'ready') return '#69db7c'
  if (status === 'warning') return '#ffd43b'
  if (status === 'failed') return '#ff6b6b'
  return '#868e96'
}

function defaultPreviewUrl() {
  return `${window.location.origin}/preview/`
}

function normalizePreviewUrl(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return defaultPreviewUrl()
  if (trimmed.startsWith('/')) return `${window.location.origin}${trimmed}`
  if (/^https?:\/\/localhost:3000\/?$/i.test(trimmed)) return defaultPreviewUrl()
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace('http://localhost:5173', 'http://127.0.0.1:5173')
  return `http://${trimmed}`
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setMatches(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])

  return matches
}

// ── API helpers ──────────────────────────────────────────────────────
const ACCESS_TOKEN_KEY = 'zflowAccessToken'

function storedAccessToken() {
  return window.localStorage.getItem(ACCESS_TOKEN_KEY) || ''
}

function apiHeaders(): Record<string, string> {
  const token = storedAccessToken().trim()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['X-ZFLOW-Token'] = token
  return headers
}

const api = {
  get: (url: string) => fetch(url, { headers: apiHeaders() }).then(r => r.json()),
  post: (url: string, body: unknown) =>
    fetch(url, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(body) })
      .then(r => r.json()),
}

// ── Colour-code terminal lines ────────────────────────────────────────
function lineClass(line: string): string {
  if (/❌|SPAWN ERROR|Error:|error:|Cannot find|ENOENT|failed|FAILED/.test(line)) return '#ff6b6b'
  if (/✅|success|done|Done|running|started|complete|Ready/.test(line)) return '#69db7c'
  if (/⚠️|warn|WARN|warning/.test(line)) return '#ffd43b'
  if (/⚡|🧠|🔧|📁|📝|🚀|🔑|╔|╚|║/.test(line)) return '#74c0fc'
  if (line.startsWith('  ') || line.startsWith('──')) return '#868e96'
  return '#ced4da'
}

// ── Main App ─────────────────────────────────────────────────────────
export default function App() {
  // Config
  const [hasApiKey, setHasApiKey] = useState(false)
  const [accessTokenInput, setAccessTokenInput] = useState(() => storedAccessToken())
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [anthropicKeyInput, setAnthropicKeyInput] = useState('')
  const [kimiCommandInput, setKimiCommandInput] = useState('')
  const [kimiArgsInput, setKimiArgsInput] = useState('')
  const [gemmaModelInput, setGemmaModelInput] = useState('gemma3:27b')
  const [agentConfig, setAgentConfig] = useState<AgentConfig>({ hasAnthropicApiKey: false, requiresAccessToken: false, kimiCommand: '', kimiArgs: '', gemmaModel: 'gemma3:27b' })
  const [showSettings, setShowSettings] = useState(false)
  const [claudeStatus, setClaudeStatus] = useState<{ exists: boolean; path: string } | null>(null)
  const [builders, setBuilders] = useState<BuilderStatus[]>([])
  const [selectedBuilder, setSelectedBuilder] = useState<BuilderChoice>('auto')
  const [checkingBuilders, setCheckingBuilders] = useState(false)
  const [memories, setMemories] = useState<MemoryRecord[]>([])
  const [memoryCount, setMemoryCount] = useState(0)

  // Brain chat
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [brainError, setBrainError] = useState<string | null>(null)

  // Agent / terminal
  const [termLines, setTermLines] = useState<string[]>([])
  const [agentRunning, setAgentRunning] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [panel, setPanel] = useState<Panel>('terminal')
  const [mobileView, setMobileView] = useState<MobileView>('chat')
  const [termBadge, setTermBadge] = useState(0)
  const [activeBuilder, setActiveBuilder] = useState('Builder')
  const isMobile = useMediaQuery('(max-width: 860px)')

  // WebSocket
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Refs for scroll
  const chatEndRef = useRef<HTMLDivElement>(null)
  const termEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const refreshConfig = useCallback(() => {
    api.get('/api/config')
      .then(d => {
        setHasApiKey(!!d.hasApiKey)
        const next = {
          hasAnthropicApiKey: !!d.hasAnthropicApiKey,
          requiresAccessToken: !!d.requiresAccessToken,
          kimiCommand: d.kimiCommand || '',
          kimiArgs: d.kimiArgs || '',
          gemmaModel: d.gemmaModel || 'gemma3:27b',
        }
        setAgentConfig(next)
        setKimiCommandInput(next.kimiCommand)
        setKimiArgsInput(next.kimiArgs)
        setGemmaModelInput(next.gemmaModel)
      })
      .catch(() => {})
  }, [])

  const refreshMemory = useCallback(() => {
    api.get('/api/memory?limit=8')
      .then(d => {
        setMemories(d.items || [])
        setMemoryCount(d.count || 0)
      })
      .catch(() => {})
  }, [])

  const refreshBuilders = useCallback(() => {
    setCheckingBuilders(true)
    api.get('/api/builders/diagnostics')
      .then(d => {
        const next = d.builders || []
        setBuilders(next)
        const claude = next.find((b: BuilderStatus) => b.id === 'claude-code')
        if (claude) setClaudeStatus({ exists: !!claude.installed, path: claude.path || '' })
      })
      .catch(() => {
        api.get('/api/health').then(d => {
          setClaudeStatus({ exists: d.claudeExists, path: d.claude })
          setBuilders(d.builders || [])
        }).catch(() => {})
      })
      .finally(() => setCheckingBuilders(false))
  }, [])

  const syncRuntimeState = useCallback(() => {
    api.get('/api/health')
      .then(d => {
        setAgentRunning(wasRunning => {
          if (wasRunning && !d.agentRunning && d.lastPreviewUrl) {
            setPreviewUrl(d.lastPreviewUrl)
            setPanel('preview')
          } else if (d.lastPreviewUrl && !previewUrl.trim()) {
            setPreviewUrl(d.lastPreviewUrl)
          }
          return !!d.agentRunning
        })
      })
      .catch(() => {})
  }, [previewUrl])

  // ── WebSocket ────────────────────────────────────────────────────
  const connectWS = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const token = storedAccessToken().trim()
    const qs = token ? `?zflowToken=${encodeURIComponent(token)}` : ''
    const ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('[ws] connected')
      if (reconnectRef.current) { clearTimeout(reconnectRef.current); reconnectRef.current = null }
      syncRuntimeState()
    }

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string)
        switch (msg.type) {
          case 'terminal:data':
            setTermLines(prev => [...prev, ...msg.text.split('\n').filter(Boolean)])
            setTermBadge(b => b + 1)
            break
          case 'terminal:replay':
            setTermLines(msg.text.split('\n').filter(Boolean))
            break
          case 'agent:started':
            setAgentRunning(true)
            setActiveBuilder(msg.label || msg.model || 'Builder')
            setPanel('terminal')
            setMobileView('terminal')
            setTermBadge(0)
            break
          case 'agent:done':
            setAgentRunning(false)
            if (msg.previewUrl) {
              setPreviewUrl(msg.previewUrl)
              setPanel('preview')
              setMobileView('preview')
            }
            break
          case 'build:done':
            if (msg.url) { setPreviewUrl(msg.url); setPanel('preview'); setMobileView('preview') }
            break
          case 'reset':
            setTermLines([])
            setPreviewUrl('')
            setAgentRunning(false)
            setMobileView('chat')
            break
          case 'memory:updated':
            setMemoryCount(msg.count || 0)
            refreshMemory()
            break
        }
      } catch {}
    }

    ws.onclose = () => {
      console.log('[ws] disconnected — reconnecting in 2s')
      reconnectRef.current = setTimeout(connectWS, 2000)
    }
  }, [refreshMemory, syncRuntimeState])

  // ── Init ─────────────────────────────────────────────────────────
  useEffect(() => {
    connectWS()
    refreshConfig()
    refreshBuilders()
    refreshMemory()
    syncRuntimeState()
    const runtimeTimer = setInterval(syncRuntimeState, 5000)
    return () => {
      wsRef.current?.close()
      if (reconnectRef.current) clearTimeout(reconnectRef.current)
      clearInterval(runtimeTimer)
    }
  }, [connectWS, refreshBuilders, refreshConfig, refreshMemory, syncRuntimeState])

  // Auto-scroll chat
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, sending])

  // Auto-scroll terminal
  useEffect(() => { termEndRef.current?.scrollIntoView({ behavior: 'auto' }) }, [termLines])

  useEffect(() => {
    if (panel === 'preview' && (!previewUrl.trim() || /^https?:\/\/localhost:3000\/?$/i.test(previewUrl.trim()))) {
      setPreviewUrl(defaultPreviewUrl())
    }
  }, [panel, previewUrl])

  // ── Actions ───────────────────────────────────────────────────────
  async function saveApiKey() {
    const accessToken = accessTokenInput.trim()
    if (accessToken) window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
    else window.localStorage.removeItem(ACCESS_TOKEN_KEY)

    const body: Record<string, string> = {
      kimiCommand: kimiCommandInput.trim(),
      kimiArgs: kimiArgsInput.trim(),
      gemmaModel: gemmaModelInput.trim() || 'gemma3:27b',
    }
    if (apiKeyInput.trim()) body.openaiApiKey = apiKeyInput.trim()
    if (anthropicKeyInput.trim()) body.anthropicApiKey = anthropicKeyInput.trim()

    const r = await api.post('/api/config', body)
    if (r.ok) {
      setApiKeyInput('')
      setAnthropicKeyInput('')
      refreshConfig()
      refreshBuilders()
    }
    wsRef.current?.close()
  }

  async function sendMessage() {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
    setSending(true)
    setBrainError(null)
    setMessages(prev => [...prev, { role: 'user', content: text }])

    try {
      const r = await api.post('/api/brain/chat', { message: text, builder: selectedBuilder })
      if (r.error) {
        setBrainError(r.error)
        setMessages(prev => prev.slice(0, -1))
      } else {
        setMessages(prev => [...prev, { role: 'assistant', content: r.message, action: r.action }])
        if (r.action === 'build' || r.action === 'fix') {
          setAgentRunning(true)
          setPanel('terminal')
          setMobileView('terminal')
          setTermBadge(0)
        }
        if (r.action === 'done' && r.done?.url) {
          setPreviewUrl(r.done.url)
          setPanel('preview')
          setMobileView('preview')
        }
      }
    } catch (e: any) {
      setBrainError(e.message || 'Network error')
      setMessages(prev => prev.slice(0, -1))
    } finally {
      setSending(false)
    }
  }

  async function resetAll() {
    await api.post('/api/brain/reset', {})
    setMessages([])
    setBrainError(null)
    setTermLines([])
    setPreviewUrl('')
    setAgentRunning(false)
    setMobileView('chat')
  }

  async function stopAgent() {
    await api.post('/api/agent/stop', {})
    setAgentRunning(false)
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
  }

  function resizeTA(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'
  }

  function switchPanel(p: Panel) {
    setPanel(p)
    setMobileView(p)
    if (p === 'terminal') setTermBadge(0)
    if (p === 'preview' && (!previewUrl.trim() || /^https?:\/\/localhost:3000\/?$/i.test(previewUrl.trim()))) {
      setPreviewUrl(defaultPreviewUrl())
    }
  }

  function loadPreviewUrl() {
    const url = normalizePreviewUrl(previewUrl)
    setPreviewUrl(url)
    setPanel('preview')
    setMobileView('preview')
  }

  // ── Render ────────────────────────────────────────────────────────
  const forceMode = isForceCommand(input)
  const manualBuilderMode = selectedBuilder !== 'auto'
  const inputBlocked = sending
  const canSend = !!input.trim() && !sending && (hasApiKey || forceMode || manualBuilderMode)
  const readyBuilders = builders.filter(b => b.ready || b.status === 'ready').length
  const builderSummary = builders.length ? `Live ${readyBuilders}/${builders.length} agents ready` : 'Detecting agents'
  const selectedBuilderLabel = selectedBuilder === 'auto'
    ? 'Auto Brain'
    : selectedBuilder === 'all'
      ? 'All builders'
      : builders.find(b => b.id === selectedBuilder)?.label || selectedBuilder
  const builderTabs: Array<{ id: BuilderChoice; label: string; sub: string; status?: BuilderStatus['status']; disabled?: boolean }> = [
    { id: 'auto', label: 'Auto', sub: 'Brain chooses', status: 'ready' },
    ...(['claude-code', 'codex', 'kimi', 'gemma'] as BuilderChoice[]).map(id => {
      const b = builders.find(item => item.id === id)
      return {
        id,
        label: b?.label?.replace(' Code', '') || id,
        sub: b?.status === 'missing' ? 'missing' : b?.status === 'failed' ? 'failed' : b?.status === 'warning' ? 'warning' : b?.ready ? 'ready' : 'check',
        status: b?.status,
        disabled: !!b && !b.installed,
      }
    }),
    { id: 'all', label: 'All', sub: `${readyBuilders} ready`, status: readyBuilders > 0 ? 'ready' : builders.some(b => b.installed) ? 'warning' : 'missing', disabled: builders.length > 0 && readyBuilders === 0 },
  ]

  return (
    <div className="zflow-shell" style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#0a0a0b', color: '#e9ecef', fontFamily: 'Inter, system-ui, sans-serif', overflow: 'hidden' }}>

      {/* ── TOP BAR ──────────────────────────────────────────────── */}
      <div className="zflow-topbar" style={{ height: 52, flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 20px', gap: 12, background: '#111114', borderBottom: '1px solid #1e1e24', zIndex: 10 }}>

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'linear-gradient(135deg, #e84a2b, #a83218)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, boxShadow: '0 0 16px rgba(232,74,43,0.4)' }}>⚡</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: '-0.02em', color: '#f8f9fa' }}>
              ZFLOW <span style={{ color: '#e84a2b' }}>BRAIN</span>
            </div>
            <div style={{ fontSize: 9, color: '#6c757d', fontFamily: 'monospace', letterSpacing: '0.1em', textTransform: 'uppercase' }}>GPT-4o brain to builders</div>
          </div>
        </div>

        <div className="zflow-top-spacer" style={{ flex: 1 }} />

        {/* Builder status */}
        {builders.length > 0 && (
          <div style={{ fontSize: 10, fontFamily: 'monospace', padding: '3px 8px', borderRadius: 4, background: readyBuilders ? 'rgba(105,219,124,0.1)' : 'rgba(255,107,107,0.1)', border: `1px solid ${readyBuilders ? 'rgba(105,219,124,0.3)' : 'rgba(255,107,107,0.3)'}`, color: readyBuilders ? '#69db7c' : '#ff6b6b' }}>
            {builderSummary}
          </div>
        )}
        <div className="zflow-memory-badge" style={{ fontSize: 10, fontFamily: 'monospace', padding: '3px 8px', borderRadius: 4, background: 'rgba(116,192,252,0.08)', border: '1px solid rgba(116,192,252,0.22)', color: '#74c0fc' }}>
          Memory {memoryCount}
        </div>

        {/* Agent running badge */}
        {agentRunning && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, padding: '4px 10px', borderRadius: 6, background: 'rgba(255,212,59,0.1)', border: '1px solid rgba(255,212,59,0.3)', color: '#ffd43b' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ffd43b', display: 'inline-block', animation: 'pulse 1.5s infinite' }} />
            Building with {activeBuilder}
          </div>
        )}

        {/* Settings */}
        <button onClick={() => setShowSettings(s => !s)} style={{ padding: '5px 12px', borderRadius: 6, background: showSettings ? 'rgba(232,74,43,0.15)' : 'rgba(255,255,255,0.05)', border: `1px solid ${showSettings ? 'rgba(232,74,43,0.4)' : 'rgba(255,255,255,0.1)'}`, color: '#ced4da', fontSize: 12, cursor: 'pointer' }}>
          ⚙ Settings
        </button>

        {/* New project */}
        <button onClick={resetAll} style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#adb5bd', fontSize: 12, cursor: 'pointer' }}>
          ↺ New
        </button>
      </div>

      {/* ── SETTINGS PANEL ───────────────────────────────────────── */}
      {showSettings && (
        <div className="zflow-settings" style={{ background: '#15151a', borderBottom: '1px solid #1e1e24', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: agentConfig.requiresAccessToken ? '#ffd43b' : '#868e96', whiteSpace: 'nowrap' }}>Access Token:</span>
          <input
            type="password"
            value={accessTokenInput}
            onChange={e => setAccessTokenInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && saveApiKey()}
            placeholder={agentConfig.requiresAccessToken ? 'Required on cloud' : 'Optional ZFLOW_ACCESS_TOKEN'}
            style={{ flex: 1, maxWidth: 260, background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 12, outline: 'none', fontFamily: 'monospace' }}
          />
          <span style={{ fontSize: 12, color: '#868e96', whiteSpace: 'nowrap' }}>OpenAI Key:</span>
          <input
            type="password"
            value={apiKeyInput}
            onChange={e => setApiKeyInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && saveApiKey()}
            placeholder={hasApiKey ? '● ● ● ● ● ● (set)' : 'sk-proj-...'}
            style={{ flex: 1, maxWidth: 360, background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 12, outline: 'none', fontFamily: 'monospace' }}
          />
          <span style={{ fontSize: 12, color: '#868e96', whiteSpace: 'nowrap' }}>Anthropic Key:</span>
          <input
            type="password"
            value={anthropicKeyInput}
            onChange={e => setAnthropicKeyInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && saveApiKey()}
            placeholder={agentConfig.hasAnthropicApiKey ? 'set' : 'sk-ant-...'}
            style={{ flex: 1, maxWidth: 300, background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 12, outline: 'none', fontFamily: 'monospace' }}
          />
          <button onClick={saveApiKey} style={{ padding: '6px 14px', borderRadius: 6, background: '#e84a2b', border: 'none', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
            Save Settings
          </button>
          <button onClick={refreshBuilders} disabled={checkingBuilders} style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(105,219,124,0.08)', border: '1px solid rgba(105,219,124,0.25)', color: '#69db7c', fontSize: 12, cursor: checkingBuilders ? 'wait' : 'pointer', opacity: checkingBuilders ? 0.65 : 1 }}>
            {checkingBuilders ? 'Checking Builders' : 'Check Builders'}
          </button>
          <button onClick={refreshMemory} style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(116,192,252,0.08)', border: '1px solid rgba(116,192,252,0.25)', color: '#74c0fc', fontSize: 12, cursor: 'pointer' }}>
            Refresh Memory
          </button>
          <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 10, color: '#868e96' }}>
              Kimi command
              <input value={kimiCommandInput} onChange={e => setKimiCommandInput(e.target.value)} placeholder="kimi or full CLI path" style={{ background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 11, outline: 'none', fontFamily: 'monospace' }} />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 10, color: '#868e96' }}>
              Kimi args
              <input value={kimiArgsInput} onChange={e => setKimiArgsInput(e.target.value)} placeholder="optional args" style={{ background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 11, outline: 'none', fontFamily: 'monospace' }} />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 10, color: '#868e96' }}>
              Gemma model
              <input value={gemmaModelInput} onChange={e => setGemmaModelInput(e.target.value)} placeholder="gemma3:27b" style={{ background: '#0a0a0b', border: '1px solid #2c2c35', borderRadius: 6, padding: '6px 10px', color: '#f8f9fa', fontSize: 11, outline: 'none', fontFamily: 'monospace' }} />
            </label>
          </div>
          <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8, marginTop: 4 }}>
            {builders.map(b => (
              <div key={b.id} style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.035)', border: `1px solid ${builderColor(b.status)}55`, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: builderColor(b.status), flexShrink: 0 }} />
                  <span style={{ fontSize: 11, color: '#dee2e6', fontWeight: 700 }}>{b.label}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 9, color: builderColor(b.status), fontFamily: 'monospace' }}>{b.status || (b.installed ? 'installed' : 'missing')}</span>
                </div>
                <div style={{ fontSize: 10, color: '#868e96', fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.path || b.installHint}</div>
                {b.diagnostic && <div style={{ fontSize: 10, color: '#adb5bd', lineHeight: 1.35, maxHeight: 40, overflow: 'hidden', marginTop: 4 }}>{b.diagnostic}</div>}
              </div>
            ))}
          </div>
          <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, marginTop: 4 }}>
            {memories.length === 0 ? (
              <div style={{ fontSize: 11, color: '#6c757d' }}>No memory records yet. Project notes, force prompts, fixes, errors, and builder results will be recorded here.</div>
            ) : memories.slice(0, 4).map(item => (
              <div key={item.id} style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.07)', minWidth: 0 }}>
                <div style={{ fontSize: 10, color: '#74c0fc', fontFamily: 'monospace', marginBottom: 4 }}>{item.category} · {item.source}</div>
                <div style={{ fontSize: 11, color: '#adb5bd', lineHeight: 1.45, maxHeight: 48, overflow: 'hidden' }}>{item.content}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── BODY ─────────────────────────────────────────────────── */}
      <div className="zflow-body" style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* ── LEFT: BRAIN CHAT ─────────────────────────────────── */}
        <div className={`zflow-chat ${isMobile && mobileView !== 'chat' ? 'zflow-mobile-hidden' : ''}`} style={{ width: 460, flexShrink: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #1e1e24', background: '#0e0e12' }}>

          {/* Chat header */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #1e1e24', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(105,219,124,0.12)', border: '1px solid rgba(105,219,124,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>🧠</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#f8f9fa' }}>ZFLOW Brain</div>
              <div style={{ fontSize: 10, color: '#6c757d' }}>Adaptive planner · force prompt controller</div>
            </div>
          </div>

          {/* API key warning */}
          {!hasApiKey && (
            <div style={{ margin: '12px 16px 0', padding: '10px 12px', background: 'rgba(255,212,59,0.06)', border: '1px solid rgba(255,212,59,0.2)', borderRadius: 8, fontSize: 12, color: '#ffd43b' }}>
              OpenAI key is needed for Brain planning. Manual /force, /fix, and /build commands can run installed builders directly.
            </div>
          )}

          {/* Builder tabs */}
          <div style={{ padding: '10px 12px 0', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, flexShrink: 0 }}>
            {builderTabs.map(tab => {
              const active = selectedBuilder === tab.id
              const color = builderColor(tab.status)
              return (
                <button
                  key={tab.id}
                  disabled={tab.disabled || sending}
                  onClick={() => setSelectedBuilder(tab.id)}
                  title={tab.id === 'auto' ? 'ChatGPT plans, asks questions, then chooses builders.' : `Force ${tab.label} to edit files, validate, and report the build.`}
                  style={{
                    minHeight: 44,
                    padding: '7px 8px',
                    borderRadius: 8,
                    background: active ? 'rgba(232,74,43,0.14)' : 'rgba(255,255,255,0.035)',
                    border: `1px solid ${active ? 'rgba(232,74,43,0.45)' : 'rgba(255,255,255,0.08)'}`,
                    color: tab.disabled ? '#495057' : '#dee2e6',
                    cursor: tab.disabled || sending ? 'not-allowed' : 'pointer',
                    textAlign: 'left',
                    opacity: tab.disabled ? 0.45 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, boxShadow: active ? `0 0 10px ${color}` : 'none', flexShrink: 0 }} />
                    <span style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab.label}</span>
                  </div>
                  <div style={{ fontSize: 9, color: active ? '#f1a38d' : '#6c757d', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab.sub}</div>
                </button>
              )
            })}
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>

            {messages.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16, textAlign: 'center', padding: '0 24px' }}>
                <div style={{ fontSize: 40 }}>⚡</div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#f8f9fa', marginBottom: 6 }}>What are we building?</div>
                  <div style={{ fontSize: 13, color: '#6c757d', lineHeight: 1.6 }}>Describe the project. The Brain asks only relevant technical, design, and deployment questions, then selects Claude, Codex, Kimi, Gemma, or a builder team.</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
                  {[
                    ['🏦', 'SaaS Dashboard', 'Charts, auth, billing'],
                    ['🛒', 'E-commerce Store', 'Cart, Stripe, catalog'],
                    ['💬', 'Real-time Chat', 'WebSocket, rooms'],
                    ['🤖', 'AI Tool', 'GPT integration, UI'],
                  ].map(([icon, label, desc]) => (
                    <button key={label} onClick={() => { setInput(`Build a ${label}: ${desc}`); inputRef.current?.focus() }}
                      style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s' }}
                      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(232,74,43,0.08)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(232,74,43,0.25)' }}
                      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.03)'; (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.07)' }}
                    >
                      <div style={{ fontSize: 16, marginBottom: 4 }}>{icon}</div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#dee2e6' }}>{label}</div>
                      <div style={{ fontSize: 10, color: '#6c757d', marginTop: 2 }}>{desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: msg.role === 'user' ? 'row-reverse' : 'row', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ width: 26, height: 26, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0, marginTop: 2, background: msg.role === 'user' ? 'rgba(232,74,43,0.2)' : 'rgba(105,219,124,0.12)', border: `1px solid ${msg.role === 'user' ? 'rgba(232,74,43,0.35)' : 'rgba(105,219,124,0.25)'}` }}>
                  {msg.role === 'user' ? '👤' : '🧠'}
                </div>
                <div style={{ maxWidth: '82%', padding: '10px 13px', borderRadius: msg.role === 'user' ? '16px 4px 16px 16px' : '4px 16px 16px 16px', fontSize: 13, lineHeight: 1.65, background: msg.role === 'user' ? 'linear-gradient(135deg, #e84a2b, #c0391b)' : 'rgba(255,255,255,0.04)', border: msg.role === 'user' ? 'none' : '1px solid rgba(255,255,255,0.07)', color: msg.role === 'user' ? '#fff' : '#ced4da', boxShadow: msg.role === 'user' ? '0 4px 16px rgba(232,74,43,0.3)' : 'none', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {msg.content}
                  {msg.action === 'build' && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 11, color: '#ffd43b', display: 'flex', alignItems: 'center', gap: 5 }}>
                      Launching selected builder...
                    </div>
                  )}
                  {msg.action === 'done' && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.1)', fontSize: 11, color: '#69db7c' }}>
                      ✅ Build complete
                    </div>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ width: 26, height: 26, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, background: 'rgba(105,219,124,0.12)', border: '1px solid rgba(105,219,124,0.25)' }}>🧠</div>
                <div style={{ padding: '10px 14px', borderRadius: '4px 16px 16px 16px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', display: 'flex', gap: 4, alignItems: 'center' }}>
                  {[0, 1, 2].map(i => <span key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: '#e84a2b', display: 'inline-block', animation: `bounce 1.1s ${i * 0.18}s ease-in-out infinite` }} />)}
                </div>
              </div>
            )}

            {brainError && (
              <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(255,107,107,0.08)', border: '1px solid rgba(255,107,107,0.25)', fontSize: 12, color: '#ff6b6b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>⚠ {brainError}</span>
                <button onClick={() => setBrainError(null)} style={{ background: 'none', border: 'none', color: '#ff6b6b', cursor: 'pointer', fontSize: 14 }}>×</button>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <div style={{ padding: '12px 16px', borderTop: '1px solid #1e1e24', flexShrink: 0 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: '10px 12px', transition: 'border-color 0.2s' }}
              onFocus={e => (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(232,74,43,0.35)'}
              onBlur={e => (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(255,255,255,0.08)'}
            >
              <textarea ref={inputRef} value={input} onChange={resizeTA} onKeyDown={onKey}
                disabled={inputBlocked}
                placeholder={manualBuilderMode ? `Force ${selectedBuilderLabel} to build or fix something` : !hasApiKey ? 'Add key for Brain, or select a builder tab for manual build mode' : sending ? 'Brain is thinking...' : 'Describe your project idea or select a builder tab'}
                rows={1}
                style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', resize: 'none', fontSize: 13, color: '#f8f9fa', lineHeight: 1.6, minHeight: 24, maxHeight: 160, fontFamily: 'inherit', caretColor: '#e84a2b', opacity: inputBlocked ? 0.5 : 1 }}
              />
              <button onClick={sendMessage} disabled={!canSend}
                style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg, #e84a2b, #c0391b)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0, opacity: canSend ? 1 : 0.3, transition: 'opacity 0.2s', boxShadow: '0 2px 10px rgba(232,74,43,0.4)' }}>
                ↑
              </button>
            </div>
            <div style={{ fontSize: 10, color: '#495057', marginTop: 6, textAlign: 'center' }}>
              {manualBuilderMode ? `${selectedBuilderLabel} autonomous build mode` : 'Auto Brain asks questions before building'} · Enter to send · Shift+Enter for new line
            </div>
          </div>
        </div>

        {/* ── RIGHT: TERMINAL + PREVIEW ─────────────────────────── */}
        <div className={`zflow-workspace ${isMobile && mobileView === 'chat' ? 'zflow-mobile-hidden' : ''}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

          {/* Tab bar */}
          <div style={{ height: 42, flexShrink: 0, display: 'flex', alignItems: 'center', background: '#111114', borderBottom: '1px solid #1e1e24', padding: '0 4px', gap: 2 }}>
            {(['terminal', 'preview'] as Panel[]).map(p => (
              <button key={p} onClick={() => switchPanel(p)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 500, cursor: 'pointer', background: panel === p ? 'rgba(255,255,255,0.07)' : 'transparent', border: `1px solid ${panel === p ? 'rgba(255,255,255,0.12)' : 'transparent'}`, color: panel === p ? '#f8f9fa' : '#6c757d', transition: 'all 0.15s' }}>
                {p === 'terminal' ? '⬛' : '🌐'}
                {p === 'terminal' ? 'Terminal' : 'Preview'}
                {p === 'terminal' && agentRunning && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ffd43b', display: 'inline-block', animation: 'pulse 1.5s infinite' }} />}
                {p === 'terminal' && !agentRunning && termBadge > 0 && <span style={{ fontSize: 9, background: '#e84a2b', color: '#fff', borderRadius: 3, padding: '1px 4px', fontWeight: 700 }}>{termBadge > 99 ? '99+' : termBadge}</span>}
              </button>
            ))}

            <div style={{ flex: 1 }} />

            {agentRunning && (
              <button onClick={stopAgent} style={{ padding: '5px 12px', borderRadius: 6, background: 'rgba(255,107,107,0.1)', border: '1px solid rgba(255,107,107,0.3)', color: '#ff6b6b', fontSize: 11, cursor: 'pointer', marginRight: 8 }}>
                ⏹ Stop Agent
              </button>
            )}

            {termLines.length > 0 && (
              <button onClick={() => setTermLines([])} style={{ padding: '5px 10px', borderRadius: 6, background: 'transparent', border: 'none', color: '#495057', fontSize: 11, cursor: 'pointer', marginRight: 4 }}>
                Clear
              </button>
            )}
          </div>

          {/* Terminal panel */}
          {panel === 'terminal' && (
            <div style={{ flex: 1, background: '#060608', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace', fontSize: 12, lineHeight: 1.75 }}>
                {termLines.length === 0 && !agentRunning && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12, color: '#495057', textAlign: 'center' }}>
                    <span style={{ fontSize: 36 }}>⬛</span>
                    <div style={{ fontSize: 13, fontFamily: 'inherit' }}>Terminal output appears here when builders run.</div>
                    <div style={{ fontSize: 11, color: '#343a40' }}>Brain scopes it, selects builders, forces implementation and fixes</div>
                  </div>
                )}
                {termLines.length === 0 && agentRunning && (
                  <div style={{ color: '#ffd43b', fontFamily: 'inherit' }}>
                    <div>Launching {activeBuilder}...</div>
                    <div style={{ color: '#495057', marginTop: 8 }}>First output may take 10-30 seconds. The builder is reading the force prompt via stdin.</div>
                  </div>
                )}
                {termLines.map((line, i) => (
                  <div key={i} style={{ color: lineClass(line), whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                    {line || ' '}
                  </div>
                ))}
                {agentRunning && termLines.length > 0 && (
                  <div style={{ color: '#ffd43b', animation: 'pulse 1s infinite', marginTop: 4 }}>▌</div>
                )}
                <div ref={termEndRef} />
              </div>
            </div>
          )}

          {/* Preview panel */}
          {panel === 'preview' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '8px 12px', borderBottom: '1px solid #1e1e24', display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
                <span style={{ color: '#6c757d', fontSize: 12 }}>🌐</span>
                <input
                  value={previewUrl}
                  onChange={e => setPreviewUrl(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') loadPreviewUrl() }}
                  placeholder={`${window.location.origin}/preview/`}
                  style={{ flex: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 6, padding: '5px 10px', color: '#ced4da', fontSize: 11, outline: 'none', fontFamily: 'monospace' }}
                />
                <button onClick={loadPreviewUrl} style={{ fontSize: 11, color: '#ced4da', padding: '5px 10px', borderRadius: 5, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)', cursor: 'pointer' }}>
                  Load
                </button>
                {previewUrl && (
                  <a href={previewUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#6c757d', textDecoration: 'none', padding: '4px 8px', borderRadius: 5, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)' }}>↗</a>
                )}
              </div>
              <div style={{ flex: 1, overflow: 'hidden' }}>
                {previewUrl ? (
                  <iframe src={previewUrl} style={{ width: '100%', height: '100%', border: 'none', background: '#fff' }} title="Preview" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 10, color: '#495057', textAlign: 'center' }}>
                    <span style={{ fontSize: 36 }}>🌐</span>
                    <div style={{ fontSize: 13 }}>Preview loads automatically when a builder creates files.</div>
                    <div style={{ fontSize: 11, color: '#343a40' }}>Or enter a URL above manually.</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {isMobile && (
        <nav className="zflow-mobile-nav" aria-label="Mobile navigation">
          {([
            ['chat', 'Brain'],
            ['terminal', termBadge > 0 ? `Terminal ${termBadge > 99 ? '99+' : termBadge}` : 'Terminal'],
            ['preview', 'Preview'],
          ] as Array<[MobileView, string]>).map(([view, label]) => (
            <button
              key={view}
              onClick={() => {
                setMobileView(view)
                if (view !== 'chat') switchPanel(view)
                if (view === 'terminal') setTermBadge(0)
              }}
              className={mobileView === view ? 'active' : ''}
            >
              <span>{view === 'chat' ? 'Brain' : view === 'terminal' ? 'Terminal' : 'Preview'}</span>
              <strong>{label}</strong>
            </button>
          ))}
        </nav>
      )}

      <style>{`
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(232,74,43,0.25); border-radius: 99px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(232,74,43,0.5); }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes bounce { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-6px)} }
        button { transition: all 0.15s; }
        textarea { font-family: inherit; }
        .zflow-mobile-nav { display: none; }

        @media (max-width: 860px) {
          html, body, #root { height: 100%; overflow: hidden; }
          .zflow-shell {
            height: 100dvh !important;
            min-width: 0 !important;
          }
          .zflow-topbar {
            height: auto !important;
            min-height: 56px !important;
            padding: 8px 10px !important;
            gap: 8px !important;
            flex-wrap: wrap !important;
          }
          .zflow-top-spacer {
            flex-basis: 100% !important;
            height: 0 !important;
            order: 2 !important;
          }
          .zflow-memory-badge {
            display: none !important;
          }
          .zflow-settings {
            max-height: 42dvh !important;
            overflow-y: auto !important;
            padding: 10px !important;
            align-items: stretch !important;
          }
          .zflow-settings input,
          .zflow-settings button,
          .zflow-settings label {
            max-width: none !important;
            width: 100% !important;
          }
          .zflow-body {
            min-height: 0 !important;
            padding-bottom: 66px !important;
          }
          .zflow-chat {
            width: 100% !important;
            border-right: none !important;
          }
          .zflow-workspace {
            width: 100% !important;
            min-width: 0 !important;
          }
          .zflow-mobile-hidden {
            display: none !important;
          }
          .zflow-mobile-nav {
            position: fixed;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 40;
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px;
            padding: 8px max(10px, env(safe-area-inset-left)) max(8px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-right));
            background: rgba(10, 10, 11, 0.96);
            border-top: 1px solid #1e1e24;
            backdrop-filter: blur(18px);
          }
          .zflow-mobile-nav button {
            min-height: 48px;
            border-radius: 10px;
            border: 1px solid rgba(255,255,255,0.08);
            background: rgba(255,255,255,0.04);
            color: #868e96;
            display: grid;
            place-items: center;
            gap: 2px;
            font: inherit;
          }
          .zflow-mobile-nav button.active {
            border-color: rgba(232,74,43,0.45);
            background: rgba(232,74,43,0.14);
            color: #f8f9fa;
          }
          .zflow-mobile-nav span {
            font-size: 9px;
            color: #6c757d;
          }
          .zflow-mobile-nav strong {
            font-size: 11px;
            font-weight: 700;
          }
        }
      `}</style>
    </div>
  )
}
