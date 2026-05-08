import { Home, Target, Users, Terminal, CheckCircle, Zap, Brain, MessageSquare, Settings } from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { useLayoutStore } from '@/stores/layout.store'
import { useGitStore } from '@/stores/git.store'
import { useAgentStore } from '@/stores/agent.store'

export function LeftSidebar() {
  const { sidebarExpanded } = useLayoutStore()
  const navigate = useNavigate()
  const location = useLocation()
  const { files: changedFiles } = useGitStore()
  const { taskRunning } = useAgentStore()

  const navItems = [
    { icon: Home, label: 'Home', path: '/' },
    { icon: Target, label: 'Scope', path: '/scope' },
    { icon: Users, label: 'Agents', path: '/agents', badge: taskRunning ? 1 : 0 },
    { icon: Terminal, label: 'Terminal', path: '/terminal' },
    { icon: CheckCircle, label: 'Review', path: '/review', badge: changedFiles.length },
    { icon: Zap, label: 'MCP Tools', path: '/mcp' },
    { icon: MessageSquare, label: 'ChatGPT', path: '/chat' },
    { icon: Brain, label: 'Memory', path: '/memory' },
    { icon: Settings, label: 'Settings', path: '/settings' },
  ]

  return (
    <aside className={cn(
      'bg-bg-1 border-r border-border-default flex flex-col py-3 transition-all duration-200 overflow-hidden',
      sidebarExpanded ? 'w-[220px] px-3' : 'w-14 px-2 items-center'
    )}>
      <nav className="flex flex-col gap-1">
        {navItems.map((item) => {
          const isActive = location.pathname === item.path
          const Icon = item.icon

          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={cn(
                'relative flex items-center gap-3 rounded-md transition-colors duration-100',
                sidebarExpanded ? 'px-3 py-2' : 'w-9 h-9 justify-center',
                isActive
                  ? 'bg-bg-3 text-text-primary'
                  : 'text-text-tertiary hover:bg-bg-2 hover:text-text-secondary'
              )}
            >
              {isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-0.5 bg-accent rounded-r" />
              )}
              <Icon className="w-4 h-4 flex-shrink-0" />
              {sidebarExpanded && (
                <span className="text-sm font-medium truncate">{item.label}</span>
              )}
              {item.badge && (
                <span className={cn(
                  'bg-warning text-black text-[9px] font-bold rounded-full flex items-center justify-center',
                  sidebarExpanded
                    ? 'ml-auto w-4 h-4'
                    : 'absolute -top-0.5 -right-0.5 w-3.5 h-3.5'
                )}>
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </aside>
  )
}
