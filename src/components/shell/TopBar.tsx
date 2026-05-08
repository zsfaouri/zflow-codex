import { Menu, Settings } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useLayoutStore } from '@/stores/layout.store'
import { useProjectStore } from '@/stores/project.store'
import { useAgentStore } from '@/stores/agent.store'
import { useGitStore } from '@/stores/git.store'

export function TopBar() {
  const { toggleSidebar } = useLayoutStore()
  const navigate = useNavigate()
  const { activeProject } = useProjectStore()
  const { agents } = useAgentStore()
  const { branch } = useGitStore()

  const connectedAgents = agents.filter(a => a.status !== 'not_connected')

  return (
    <header className="h-12 bg-bg-1 border-b border-border-default flex items-center px-4 gap-4 z-50">
      <button onClick={toggleSidebar} className="text-text-tertiary hover:text-text-primary transition-colors">
        <Menu className="w-4 h-4" />
      </button>

      <span className="text-md font-semibold text-text-primary whitespace-nowrap">ZFLOW Brain</span>

      {activeProject && (
        <div className="flex items-center gap-2 ml-4">
          <span className="text-sm text-text-secondary bg-bg-2 px-2.5 py-1 rounded-md border border-border-default">
            {activeProject.name}
          </span>
          {branch && (
            <span className="text-xs text-accent font-mono bg-accent/5 px-2 py-0.5 rounded-sm">
              {branch}
            </span>
          )}
        </div>
      )}

      <div className="flex-1" />

      <div className="flex items-center gap-1.5 ml-auto">
        {connectedAgents.map(agent => (
          <div
            key={agent.id}
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: agent.status === 'idle' ? '#52525B' : agent.color }}
            title={`${agent.name}: ${agent.status}`}
          />
        ))}
      </div>

      <button onClick={() => navigate('/settings')} className="text-text-tertiary hover:text-text-primary transition-colors ml-3">
        <Settings className="w-4 h-4" />
      </button>
    </header>
  )
}
