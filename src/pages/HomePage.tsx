import { useEffect, useRef, useState } from 'react'
import {
  Send, RotateCcw, Bot, User, Loader2, Zap, ExternalLink,
  Terminal, AlertCircle, Globe, ChevronRight, X,
} from 'lucide-react'
import { useBrainStore } from '@/stores/brain.store'
import { useProjectStore } from '@/stores/project.store'
import { useChatStore } from '@/stores/chat.store'
import { cn } from '@/lib/cn'

// ── Suggestion chips ──────────────────────────────────────────────
const SUGGESTIONS = [
  'Build a React dashboard with live charts',
  'Create a REST API with Node.js and Express',
  'Build a Python CLI tool',
  'Make a Next.js landing page with Tailwind',
]

export function HomePage() {
  const {
    messages, sending, error, isBuilding, buildOutput, previewUrl, phase,
    sendMessage, reset, clearError, loadSession,
  } = useBrainStore()

  const { hasApiKey, checkStatus } = useChatStore()
  const { activeProject } = useProjectStore()

  const [input, setInput] = useState('')
  const [panel, setPanel] = useState<'terminal' | 'preview'>('terminal')
  const [customUrl, setCustomUrl] = useState('')
  const [mobileView, setMobileView] = useState<'chat' | 'terminal' | 'preview'>('chat')

  const chatEndRef = useRef<HTMLDivElement>(null)
  const terminalEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { checkStatus(); loadSession() }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, sending])

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'auto' })
    if (isBuilding) { setPanel('terminal'); setMobileView('terminal') }
  }, [buildOutput, isBuilding])

  useEffect(() => {
    if (previewUrl) { setPanel('preview'); setMobileView('preview') }
  }, [previewUrl])

  function handleSend() {
    const text = input.trim()
    if (!text || sending) return
    sendMessage(text)
    setInput('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }

  const displayUrl = previewUrl || customUrl

  // ── Shared panels ─────────────────────────────────────────────
  const ChatPanel = (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-default bg-bg-1 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-success/10 flex items-center justify-center">
            <Bot className="w-4 h-4 text-success" />
          </div>
          <div>
            <p className="text-sm font-semibold text-text-primary">ZFLOW Brain</p>
            <p className="text-[10px] text-text-muted">
              {phase === 'building' ? '⚡ Building...'
                : phase === 'done' ? '✓ Done'
                : 'GPT-4o · Autonomous Builder'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {phase !== 'scoping' && (
            <span className={cn(
              'text-[10px] px-2 py-0.5 rounded-full border hidden sm:inline-flex',
              phase === 'building' ? 'bg-warning/10 border-warning/30 text-warning'
                : phase === 'done' ? 'bg-success/10 border-success/30 text-success'
                : 'bg-accent/10 border-accent/30 text-accent',
            )}>{phase}</span>
          )}
          <button onClick={() => reset()} title="New project"
            className="p-1.5 text-text-muted hover:text-text-primary transition-colors rounded-md hover:bg-bg-3">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* API key warning */}
      {!hasApiKey && (
        <div className="mx-4 mt-3 p-3 bg-warning/5 border border-warning/20 rounded-lg flex items-start gap-2 flex-shrink-0">
          <AlertCircle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
          <p className="text-xs text-text-secondary">
            OpenAI API key needed.{' '}
            <span className="text-accent">Go to Chat → Add Key</span>
          </p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
            <div className="w-14 h-14 rounded-2xl bg-success/10 flex items-center justify-center">
              <Zap className="w-7 h-7 text-success" />
            </div>
            <div>
              <p className="text-base font-semibold text-text-primary">What do you want to build?</p>
              <p className="text-sm text-text-tertiary mt-1 max-w-[280px]">
                Describe your idea. The Brain scopes it, picks the best AI model, and builds it automatically.
              </p>
            </div>
            <div className="flex flex-col gap-2 w-full max-w-[300px]">
              {SUGGESTIONS.map(s => (
                <button key={s} onClick={() => { setInput(s); inputRef.current?.focus() }}
                  className="text-xs px-3 py-2 rounded-lg bg-bg-2 border border-border-default text-text-secondary hover:bg-bg-3 hover:text-text-primary transition-colors text-left">
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, i) => (
              <div key={i} className={cn('flex gap-2', msg.role === 'user' ? 'flex-row-reverse' : '')}>
                <div className={cn(
                  'w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5',
                  msg.role === 'user' ? 'bg-accent/10' : 'bg-success/10',
                )}>
                  {msg.role === 'user'
                    ? <User className="w-3.5 h-3.5 text-accent" />
                    : <Bot className="w-3.5 h-3.5 text-success" />}
                </div>
                <div className={cn(
                  'rounded-xl px-3 py-2.5 text-sm leading-relaxed max-w-[85%]',
                  msg.role === 'user'
                    ? 'bg-accent/10 border border-accent/20 text-text-primary'
                    : 'bg-bg-2 border border-border-default text-text-secondary',
                )}>
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.action === 'build' && (
                    <p className="mt-1.5 pt-1.5 border-t border-border-subtle text-[11px] text-warning flex items-center gap-1">
                      <Zap className="w-3 h-3" /> Firing agent...
                    </p>
                  )}
                  {msg.action === 'done' && (
                    <p className="mt-1.5 pt-1.5 border-t border-border-subtle text-[11px] text-success">
                      ✓ Build complete
                    </p>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex gap-2">
                <div className="w-6 h-6 rounded-md bg-success/10 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-3.5 h-3.5 text-success" />
                </div>
                <div className="bg-bg-2 border border-border-default rounded-xl px-3 py-2.5 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 text-text-muted animate-spin" />
                  <span className="text-xs text-text-muted">Thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 px-3 py-2 bg-error/5 border border-error/20 rounded-lg">
                <AlertCircle className="w-3.5 h-3.5 text-error flex-shrink-0" />
                <span className="text-xs text-error flex-1">{error}</span>
                <button onClick={clearError} className="text-error/60 hover:text-error"><X className="w-3 h-3" /></button>
              </div>
            )}

            <div ref={chatEndRef} />
          </>
        )}
      </div>

      {/* Input */}
      <div className="p-3 border-t border-border-default flex-shrink-0 bg-bg-0">
        <div className="flex gap-2 items-end">
          <textarea
            ref={inputRef}
            value={input}
            disabled={sending || !hasApiKey}
            onChange={e => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
            }}
            onKeyDown={handleKey}
            rows={1}
            placeholder={
              !hasApiKey ? 'Add OpenAI API key first...'
                : sending ? 'Brain is thinking...'
                : 'Describe what you want to build...'
            }
            className="flex-1 bg-bg-2 border border-border-default rounded-xl px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus resize-none min-h-[42px] max-h-[120px]"
          />
          <button onClick={handleSend} disabled={!input.trim() || sending || !hasApiKey}
            className="h-[42px] w-[42px] rounded-xl bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 flex items-center justify-center flex-shrink-0 transition-colors disabled:opacity-30">
            <Send className="w-4 h-4" />
          </button>
        </div>
        {activeProject && (
          <p className="text-[10px] text-text-muted mt-1 px-1">
            Project: <span className="text-text-tertiary font-mono">{activeProject.name}</span>
          </p>
        )}
      </div>
    </div>
  )

  const TerminalPanel = (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border-default bg-bg-1 flex-shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-text-muted" />
          <span className="text-xs font-medium text-text-secondary">Terminal</span>
          {isBuilding && <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />}
        </div>
        {isBuilding && (
          <span className="text-[10px] text-warning flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" /> Building...
          </span>
        )}
        {!isBuilding && buildOutput && (
          <span className="text-[10px] text-text-muted">{buildOutput.split('\n').length} lines</span>
        )}
      </div>
      <div className="flex-1 bg-bg-0 overflow-y-auto p-4 font-mono text-xs leading-[1.8]">
        {!buildOutput && !isBuilding ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <Terminal className="w-8 h-8 text-text-muted opacity-40" />
            <p className="text-text-muted text-xs">Terminal output appears here when Claude Code builds.</p>
          </div>
        ) : !buildOutput && isBuilding ? (
          <div className="flex flex-col gap-2 pt-2">
            <div className="text-warning flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
              <span>Launching agent — waiting for first output...</span>
            </div>
            <div className="text-text-muted">This can take 10–30 seconds on first run.</div>
          </div>
        ) : (
          <>
            {buildOutput.split('\n').map((line, i) => (
              <div key={i} className={cn(
                'whitespace-pre-wrap break-all',
                /❌|error|Error|ERROR|failed|FAILED|Cannot find|ENOENT/.test(line) ? 'text-error'
                  : /⚡|🚀|🔧|📁|✓|✅|success|done|Done|running|started|complete/.test(line) ? 'text-success'
                  : /⚠|warn|WARN|warning/.test(line) ? 'text-warning'
                  : line.startsWith('$') || line.startsWith('>') || line.startsWith('─') ? 'text-text-secondary'
                  : 'text-text-tertiary',
              )}>
                {line || ' '}
              </div>
            ))}
            {isBuilding && <div className="text-warning animate-pulse mt-1">▌</div>}
            <div ref={terminalEndRef} />
          </>
        )}
      </div>
    </div>
  )

  const PreviewPanel = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border-default bg-bg-1 flex-shrink-0">
        <Globe className="w-3.5 h-3.5 text-text-muted" />
        <input
          type="text"
          placeholder="http://localhost:3000"
          value={displayUrl}
          onChange={e => setCustomUrl(e.target.value)}
          className="flex-1 bg-bg-2 border border-border-default rounded-md px-2.5 py-1 text-xs text-text-primary font-mono placeholder:text-text-muted outline-none focus:border-border-focus"
        />
        {displayUrl && (
          <a href={displayUrl} target="_blank" rel="noreferrer"
            className="text-text-muted hover:text-text-primary transition-colors flex-shrink-0">
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
      <div className="flex-1 overflow-hidden">
        {displayUrl ? (
          <iframe src={displayUrl} className="w-full h-full border-0" title="Preview"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-6">
            <Globe className="w-8 h-8 text-text-muted opacity-40" />
            <p className="text-text-muted text-xs max-w-[240px]">
              Preview loads automatically when the dev server starts, or enter a URL above.
            </p>
          </div>
        )}
      </div>
    </div>
  )

  // ── MOBILE LAYOUT (< md) ───────────────────────────────────────
  // Full-screen with bottom nav tabs
  return (
    <>
      {/* ── MOBILE ── */}
      <div className="flex flex-col md:hidden h-[calc(100vh-48px-52px)] -m-6 overflow-hidden">
        {/* Content area */}
        <div className="flex-1 overflow-hidden">
          {mobileView === 'chat' && ChatPanel}
          {mobileView === 'terminal' && TerminalPanel}
          {mobileView === 'preview' && PreviewPanel}
        </div>

        {/* Bottom tab bar */}
        <div className="flex-shrink-0 bg-bg-1 border-t border-border-default grid grid-cols-3">
          {[
            { id: 'chat' as const, icon: Bot, label: 'Chat', dot: sending },
            { id: 'terminal' as const, icon: Terminal, label: 'Terminal', dot: isBuilding },
            { id: 'preview' as const, icon: Globe, label: 'Preview', dot: !!previewUrl },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setMobileView(tab.id)}
              className={cn(
                'flex flex-col items-center gap-1 py-3 text-[10px] relative transition-colors',
                mobileView === tab.id ? 'text-accent' : 'text-text-muted',
              )}
            >
              <tab.icon className="w-5 h-5" />
              {tab.label}
              {tab.dot && (
                <span className="absolute top-2 right-[calc(50%-14px)] w-1.5 h-1.5 rounded-full bg-warning" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── DESKTOP (md+) ── */}
      <div className="hidden md:flex h-[calc(100vh-48px-52px)] -m-6 overflow-hidden">
        {/* Left: Chat */}
        <div className="w-[460px] xl:w-[500px] flex-shrink-0 flex flex-col border-r border-border-default bg-bg-0">
          {ChatPanel}
        </div>

        {/* Right: Terminal / Preview */}
        <div className="flex-1 flex flex-col overflow-hidden bg-bg-0">
          {/* Tab bar */}
          <div className="flex items-center bg-bg-1 border-b border-border-default flex-shrink-0">
            {[
              { id: 'terminal' as const, icon: Terminal, label: 'Terminal', dot: isBuilding },
              { id: 'preview' as const, icon: Globe, label: 'Preview', dot: !!previewUrl },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setPanel(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 text-sm border-b-2 transition-colors',
                  panel === tab.id
                    ? 'border-accent text-text-primary'
                    : 'border-transparent text-text-tertiary hover:text-text-secondary',
                )}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.dot && <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-hidden">
            {panel === 'terminal' ? TerminalPanel : PreviewPanel}
          </div>
        </div>
      </div>
    </>
  )
}
