import { useEffect, useRef, useState } from 'react'
import { Send, Plus, Trash2, MessageSquare, Key, Loader2, Bot, User, AlertCircle } from 'lucide-react'
import { useChatStore } from '@/stores/chat.store'
import { cn } from '@/lib/cn'

export function ChatPage() {
  const {
    sessions, activeSession, hasApiKey, sending, error,
    checkStatus, setApiKey, fetchSessions, createSession,
    openSession, deleteSession, sendMessage, clearError,
  } = useChatStore()

  const [input, setInput] = useState('')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    checkStatus()
    fetchSessions()
  }, [])

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [activeSession?.messages.length, sending])

  // Auto-focus input
  useEffect(() => {
    inputRef.current?.focus()
  }, [activeSession?.id])

  function handleSend() {
    if (!input.trim() || sending) return
    sendMessage(input.trim())
    setInput('')
    // Reset textarea height
    if (inputRef.current) inputRef.current.style.height = 'auto'
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  function handleApiKeySave() {
    if (apiKeyInput.trim()) {
      setApiKey(apiKeyInput.trim())
      setApiKeyInput('')
    }
  }

  // ── API Key Setup Screen ──────────────────────────────────────
  if (!hasApiKey) {
    return (
      <div className="max-w-[500px] mx-auto flex flex-col items-center gap-6 mt-16">
        <div className="w-14 h-14 rounded-xl bg-accent/10 flex items-center justify-center">
          <Key className="w-7 h-7 text-accent" />
        </div>
        <div className="text-center">
          <h1 className="text-xl font-semibold text-text-primary">Connect ChatGPT</h1>
          <p className="text-sm text-text-tertiary mt-2">Enter your OpenAI API key to start chatting. Your key is stored locally in ~/.zflow-brain/config.json and never sent anywhere except OpenAI.</p>
        </div>
        <div className="w-full flex gap-2">
          <input
            type="password"
            className="flex-1 bg-bg-2 border border-border-default rounded-md px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus"
            placeholder="sk-proj-..."
            value={apiKeyInput}
            onChange={e => setApiKeyInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleApiKeySave() }}
          />
          <button
            onClick={handleApiKeySave}
            disabled={!apiKeyInput.trim()}
            className="px-4 py-2.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 text-sm font-medium transition-colors disabled:opacity-40"
          >
            Save
          </button>
        </div>
        {error && (
          <p className="text-xs text-error">{error}</p>
        )}
      </div>
    )
  }

  // ── Main Chat UI ──────────────────────────────────────────────
  const visibleMessages = activeSession?.messages.filter(m => m.role !== 'system') || []

  return (
    <div className="flex h-[calc(100vh-48px-52px)] -m-6">
      {/* Sidebar — Chat Sessions */}
      <div className="w-[240px] bg-bg-1 border-r border-border-default flex flex-col flex-shrink-0">
        <div className="p-3 border-b border-border-default">
          <button
            onClick={() => createSession()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 text-sm font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {sessions.length === 0 ? (
            <p className="text-xs text-text-muted text-center mt-4">No chats yet</p>
          ) : (
            <div className="flex flex-col gap-0.5">
              {sessions.map(s => (
                <div
                  key={s.id}
                  className={cn(
                    'group flex items-center gap-2 px-2.5 py-2 rounded-md cursor-pointer transition-colors',
                    activeSession?.id === s.id
                      ? 'bg-bg-3 text-text-primary'
                      : 'text-text-secondary hover:bg-bg-2'
                  )}
                  onClick={() => openSession(s.id)}
                >
                  <MessageSquare className="w-3.5 h-3.5 flex-shrink-0 text-text-muted" />
                  <span className="text-xs flex-1 truncate">{s.title}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteSession(s.id) }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-text-muted hover:text-error transition-all"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col">
        {!activeSession ? (
          /* Empty State */
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-success/10 flex items-center justify-center">
              <Bot className="w-8 h-8 text-success" />
            </div>
            <h2 className="text-lg font-semibold text-text-primary">ChatGPT</h2>
            <p className="text-sm text-text-tertiary max-w-[300px] text-center">
              Start a new chat to get help with planning, architecture, code review, and more.
            </p>
            <button
              onClick={() => createSession()}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 text-sm font-medium transition-colors"
            >
              <Plus className="w-4 h-4" /> New Chat
            </button>
          </div>
        ) : (
          <>
            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto">
              {visibleMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3">
                  <Bot className="w-10 h-10 text-text-muted" />
                  <p className="text-sm text-text-tertiary">Send a message to start the conversation.</p>
                </div>
              ) : (
                <div className="max-w-[750px] mx-auto py-6 px-4 flex flex-col gap-5">
                  {visibleMessages.map((msg, i) => (
                    <div key={i} className={cn('flex gap-3', msg.role === 'user' ? 'justify-end' : '')}>
                      {msg.role === 'assistant' && (
                        <div className="w-7 h-7 rounded-md bg-success/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Bot className="w-4 h-4 text-success" />
                        </div>
                      )}
                      <div className={cn(
                        'rounded-lg px-4 py-3 max-w-[85%] text-sm leading-relaxed',
                        msg.role === 'user'
                          ? 'bg-accent/10 border border-accent/20 text-text-primary'
                          : 'bg-bg-2 border border-border-default text-text-secondary'
                      )}>
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      </div>
                      {msg.role === 'user' && (
                        <div className="w-7 h-7 rounded-md bg-accent/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <User className="w-4 h-4 text-accent" />
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Typing indicator */}
                  {sending && (
                    <div className="flex gap-3">
                      <div className="w-7 h-7 rounded-md bg-success/10 flex items-center justify-center flex-shrink-0">
                        <Bot className="w-4 h-4 text-success" />
                      </div>
                      <div className="bg-bg-2 border border-border-default rounded-lg px-4 py-3">
                        <Loader2 className="w-4 h-4 text-text-muted animate-spin" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Error */}
            {error && (
              <div className="mx-4 mb-2 flex items-center gap-2 px-3 py-2 bg-error/5 border border-error/20 rounded-md">
                <AlertCircle className="w-3.5 h-3.5 text-error flex-shrink-0" />
                <span className="text-xs text-error flex-1">{error}</span>
                <button onClick={clearError} className="text-xs text-error/60 hover:text-error">dismiss</button>
              </div>
            )}

            {/* Input Area */}
            <div className="border-t border-border-default p-4">
              <div className="max-w-[750px] mx-auto flex gap-2 items-end">
                <textarea
                  ref={inputRef}
                  className="flex-1 bg-bg-2 border border-border-default rounded-lg px-4 py-3 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus resize-none min-h-[44px] max-h-[200px]"
                  placeholder={sending ? 'Waiting for response...' : 'Message ChatGPT...'}
                  value={input}
                  disabled={sending}
                  onChange={e => {
                    setInput(e.target.value)
                    // Auto-resize
                    e.target.style.height = 'auto'
                    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px'
                  }}
                  onKeyDown={handleKeyDown}
                  rows={1}
                />
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || sending}
                  className="h-[44px] w-[44px] rounded-lg bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 flex items-center justify-center transition-colors disabled:opacity-30"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[10px] text-text-muted text-center mt-2">
                Model: {activeSession.model} &middot; Shift+Enter for new line
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
