import { useEffect, useRef, useState } from 'react'
import { Pause, Square, Play, Eye, Settings, RefreshCw, Send, Loader2 } from 'lucide-react'
import { StatusBadge } from '@/components/badges/StatusBadge'
import { useAgentStore } from '@/stores/agent.store'
import { useProjectStore } from '@/stores/project.store'
import { cn } from '@/lib/cn'

export function AgentsPage() {
  const { agents, fetchAgents, detectAgents, sendTask, stopTask, taskRunning, taskOutput, clearOutput, loading } = useAgentStore()
  const { activeProject } = useProjectStore()
  const [taskPrompt, setTaskPrompt] = useState('')
  const [selectedModel, setSelectedModel] = useState('claude-code')
  const [showOutput, setShowOutput] = useState(false)
  const outputRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchAgents()
  }, [])

  // Auto-scroll output as it streams
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight
    }
  }, [taskOutput])

  const activeAgents = agents.filter(a => a.status !== 'not_connected')
  const availableAgents = agents.filter(a => a.status === 'not_connected')

  function handleSendTask() {
    if (!taskPrompt.trim()) return
    setShowOutput(true)
    sendTask(taskPrompt, selectedModel).catch(() => {})
    setTaskPrompt('')
  }

  return (
    <div className="max-w-[800px] mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text-primary">Agents</h1>
        <button
          onClick={() => detectAgents()}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 transition-colors"
        >
          <RefreshCw className={cn('w-3 h-3', loading && 'animate-spin')} />
          Detect Agents
        </button>
      </div>

      {/* Send Task to Agent */}
      {activeProject && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <h3 className="text-xs font-medium text-text-tertiary uppercase tracking-wider mb-3">Send Task to Agent</h3>
          {/* Model selector */}
          <div className="mb-2">
            <select
              value={selectedModel}
              disabled={taskRunning}
              onChange={e => setSelectedModel(e.target.value)}
              className="w-full bg-bg-0 border border-border-default rounded-md px-3 py-2 text-sm text-text-primary outline-none focus:border-border-focus disabled:opacity-40"
            >
              {agents.map(a => (
                <option key={a.id} value={a.id} disabled={!a.installed}>
                  {a.name}{!a.installed ? ' (not installed)' : ''}
                </option>
              ))}
              {agents.length === 0 && (
                <option value="claude-code">Claude Code</option>
              )}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              className="flex-1 bg-bg-0 border border-border-default rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-border-focus"
              placeholder={taskRunning ? 'Agent is working...' : `Describe a task for ${agents.find(a => a.id === selectedModel)?.name || selectedModel}...`}
              value={taskPrompt}
              disabled={taskRunning}
              onChange={e => setTaskPrompt(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleSendTask() }}
            />
            {taskRunning ? (
              <button
                onClick={() => stopTask()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-error/10 border border-error/30 text-error hover:bg-error/20 text-sm transition-colors"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
            ) : (
              <button
                onClick={handleSendTask}
                disabled={!taskPrompt.trim()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 text-sm transition-colors disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" /> Send
              </button>
            )}
          </div>

          {/* Task Output */}
          {showOutput && (
            <div className="mt-3 bg-bg-0 border border-border-default rounded-md p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5 text-xs text-text-tertiary">
                  {taskRunning && <Loader2 className="w-3 h-3 animate-spin text-accent" />}
                  {taskRunning ? 'Claude is working…' : 'Output'}
                </span>
                <button
                  onClick={() => { clearOutput(); setShowOutput(false) }}
                  className="text-xs text-text-muted hover:text-text-secondary"
                >
                  Clear
                </button>
              </div>
              <div ref={outputRef} className="max-h-[300px] overflow-y-auto">
                {taskOutput ? (
                  <pre className="text-xs text-text-secondary font-mono whitespace-pre-wrap">{taskOutput}</pre>
                ) : (
                  <p className="text-xs text-text-muted font-mono">Starting…</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {activeAgents.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium text-text-tertiary uppercase tracking-wider">Connected ({activeAgents.length})</h2>
          {activeAgents.map(agent => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      )}

      {availableAgents.length > 0 && (
        <>
          <h2 className="text-xs font-medium text-text-tertiary uppercase tracking-wider mt-2">Available (Not Connected)</h2>
          <div className="flex flex-col gap-3">
            {availableAgents.map(agent => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        </>
      )}

      {agents.length === 0 && !loading && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-8 text-center">
          <p className="text-sm text-text-tertiary">No agents detected.</p>
          <p className="text-xs text-text-muted mt-1">Click "Detect Agents" to scan for installed CLI tools.</p>
        </div>
      )}
    </div>
  )
}

function AgentCard({ agent }: { agent: { id: string; name: string; role: string; color: string; status: string; currentTask?: string; lastOutput?: string; installed: boolean } }) {
  const isActive = ['coding', 'planning', 'designing', 'reviewing'].includes(agent.status)
  const isConnected = agent.status !== 'not_connected'

  return (
    <div
      className="bg-bg-2 border border-border-default rounded-lg p-4 transition-colors hover:bg-bg-2/80"
      style={{ borderLeftWidth: '3px', borderLeftColor: isConnected ? agent.color : '#52525B' }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <span
            className={cn('w-2.5 h-2.5 rounded-full', isActive && 'animate-pulse')}
            style={{ backgroundColor: isConnected ? agent.color : '#52525B' }}
          />
          <span className="text-md font-semibold text-text-primary">{agent.name}</span>
        </div>
        <StatusBadge status={agent.status as any} />
      </div>

      <div className="flex flex-col gap-1.5 mb-3">
        <p className="text-sm text-text-tertiary">Role: {agent.role}</p>
        {agent.currentTask && (
          <p className="text-sm text-text-secondary">
            Task: <span className="text-text-primary">{agent.currentTask}</span>
          </p>
        )}
        {agent.lastOutput && !agent.currentTask && (
          <p className="text-sm text-text-secondary truncate">
            Last: <span className="text-text-primary">{agent.lastOutput}</span>
          </p>
        )}
        <p className="text-xs text-text-muted">
          {agent.installed ? 'CLI detected' : 'Not installed'}
        </p>
      </div>

      <div className="flex gap-2 pt-2 border-t border-border-subtle">
        {isConnected ? (
          <>
            <ActionButton icon={Eye} label="View Logs" />
            {isActive ? (
              <ActionButton icon={Square} label="Stop" />
            ) : (
              <ActionButton icon={Play} label="Send Task" />
            )}
            <ActionButton icon={Settings} label="Configure" />
          </>
        ) : (
          <span className="text-xs text-text-muted">
            {agent.installed ? 'Ready to connect' : 'Install CLI to connect'}
          </span>
        )}
      </div>
    </div>
  )
}

function ActionButton({ icon: Icon, label }: { icon: typeof Eye; label: string }) {
  return (
    <button className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-md text-text-tertiary hover:text-text-secondary hover:bg-bg-3 transition-colors">
      <Icon className="w-3 h-3" />
      <span>{label}</span>
    </button>
  )
}
