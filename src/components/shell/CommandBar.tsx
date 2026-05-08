import { useState } from 'react'
import { ArrowUp, Command } from 'lucide-react'
import { useProjectStore } from '@/stores/project.store'
import { useTerminalStore } from '@/stores/terminal.store'
import { useAgentStore } from '@/stores/agent.store'

export function CommandBar() {
  const [value, setValue] = useState('')
  const { activeProject } = useProjectStore()
  const { execCommand } = useTerminalStore()
  const { sendTask, taskRunning } = useAgentStore()

  function handleSubmit() {
    if (!value.trim() || !activeProject) return

    const cmd = value.trim()

    if (cmd.startsWith('/')) {
      // Slash commands
      const parts = cmd.slice(1).split(' ')
      const action = parts[0]
      const rest = parts.slice(1).join(' ')

      switch (action) {
        case 'run':
        case 'exec':
          execCommand(rest, activeProject.path)
          break
        case 'ask':
        case 'claude':
          sendTask(rest).catch(err => alert(err.message))
          break
        default:
          // Treat as terminal command
          execCommand(cmd.slice(1), activeProject.path)
      }
    } else {
      // Default: send to Claude Code as a task
      sendTask(cmd).catch(err => {
        // If Claude not available, run as terminal command
        execCommand(cmd, activeProject.path)
      })
    }

    setValue('')
  }

  return (
    <div className="sticky bottom-0 z-30 bg-bg-1 border-t border-border-default">
      <div className="flex items-center h-[52px] px-4 gap-3">
        <div className="flex items-center gap-1 text-text-muted">
          <Command className="w-3 h-3" />
          <span className="text-xs font-mono">K</span>
        </div>
        <input
          className="flex-1 bg-transparent text-text-primary text-base outline-none placeholder:text-text-muted"
          placeholder={
            !activeProject
              ? 'Open a project first...'
              : taskRunning
              ? 'Agent is working...'
              : 'Type a command or ask Claude Code...'
          }
          value={value}
          disabled={!activeProject}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSubmit()
          }}
        />
        <button
          onClick={handleSubmit}
          disabled={!value.trim() || !activeProject}
          className="text-text-tertiary hover:text-text-primary transition-colors disabled:opacity-30"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
