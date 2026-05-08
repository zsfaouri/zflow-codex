import { useState, useRef, useEffect } from 'react'
import { Copy, Trash2, Play } from 'lucide-react'
import { useTerminalStore } from '@/stores/terminal.store'
import { useProjectStore } from '@/stores/project.store'
import { cn } from '@/lib/cn'

export function TerminalPage() {
  const { lines, execCommand, clear, activeSessionId, spawnTerminal } = useTerminalStore()
  const { activeProject } = useProjectStore()
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [historyIdx, setHistoryIdx] = useState(-1)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const errors = lines.filter(l => l.type === 'error')

  // Auto-scroll on new lines
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [lines.length])

  // Focus input
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function handleExec() {
    if (!input.trim() || !activeProject) return
    setHistory(prev => [input, ...prev.slice(0, 49)])
    setHistoryIdx(-1)
    execCommand(input, activeProject.path)
    setInput('')
  }

  return (
    <div className="flex flex-col h-[calc(100vh-48px-52px)] -m-6">
      {/* Tab Bar */}
      <div className="flex items-center gap-0 bg-bg-1 border-b border-border-default px-2 h-10 flex-shrink-0">
        <div className="flex items-center gap-2 px-3 py-1.5 text-sm bg-bg-0 text-text-primary border border-border-default border-b-0 rounded-t-md">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Terminal
          {errors.length > 0 && (
            <span className="w-4 h-4 rounded-full bg-error text-[9px] text-white flex items-center justify-center font-bold">
              {errors.length}
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => navigator.clipboard.writeText(lines.map(l => l.content).join('\n'))}
            className="p-1.5 text-text-tertiary hover:text-text-secondary rounded transition-colors"
            title="Copy output"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={clear}
            className="p-1.5 text-text-tertiary hover:text-text-secondary rounded transition-colors"
            title="Clear"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div
        ref={scrollRef}
        className="flex-1 bg-bg-0 overflow-y-auto p-4 font-mono text-xs leading-[1.7]"
        onClick={() => inputRef.current?.focus()}
      >
        {!activeProject ? (
          <div className="text-text-muted">Open a project to use the terminal.</div>
        ) : lines.length === 0 ? (
          <div className="text-text-muted">
            Ready. Type a command below or use the command bar.
            <br />
            <span className="text-text-tertiary">Working directory: {activeProject.path}</span>
          </div>
        ) : (
          lines.map(line => (
            <div
              key={line.id}
              className={cn(
                line.type === 'command' && 'text-text-secondary',
                line.type === 'output' && 'text-text-tertiary',
                line.type === 'success' && 'text-success',
                line.type === 'error' && 'text-error bg-error/5 -mx-2 px-2 rounded',
                line.type === 'info' && 'text-info',
                !line.content && 'h-4',
              )}
            >
              {line.content}
            </div>
          ))
        )}

        {/* Input line */}
        {activeProject && (
          <div className="flex items-center mt-1">
            <span className="text-text-tertiary">$ </span>
            <input
              ref={inputRef}
              className="flex-1 bg-transparent text-text-primary outline-none ml-1 font-mono"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleExec()
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  if (history.length > 0) {
                    const newIdx = Math.min(historyIdx + 1, history.length - 1)
                    setHistoryIdx(newIdx)
                    setInput(history[newIdx])
                  }
                }
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  if (historyIdx > 0) {
                    const newIdx = historyIdx - 1
                    setHistoryIdx(newIdx)
                    setInput(history[newIdx])
                  } else {
                    setHistoryIdx(-1)
                    setInput('')
                  }
                }
              }}
              spellCheck={false}
            />
          </div>
        )}
      </div>

      {/* Error Panel */}
      {errors.length > 0 && (
        <div className="bg-bg-1 border-t border-border-default p-3 flex-shrink-0 max-h-[150px] overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-error">{errors.length} Error{errors.length > 1 ? 's' : ''}</span>
            <button
              onClick={() => navigator.clipboard.writeText(errors.map(e => e.content).join('\n'))}
              className="text-xs text-text-tertiary hover:text-text-secondary"
            >
              Copy All
            </button>
          </div>
          {errors.slice(-3).map(err => (
            <div key={err.id} className="bg-bg-0 rounded-md p-2 font-mono text-xs text-error/80 mb-1">
              {err.content}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
