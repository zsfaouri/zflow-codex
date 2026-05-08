import { cn } from '@/lib/cn'
import type { AgentStatus } from '@/types'

interface StatusBadgeProps {
  status: AgentStatus
  showLabel?: boolean
  size?: 'sm' | 'md'
}

const statusConfig: Record<AgentStatus, { label: string; color: string }> = {
  idle: { label: 'Idle', color: 'bg-text-tertiary' },
  planning: { label: 'Planning', color: 'bg-accent-secondary' },
  coding: { label: 'Coding', color: 'bg-agent-claude-code' },
  designing: { label: 'Designing', color: 'bg-accent-secondary' },
  reviewing: { label: 'Reviewing', color: 'bg-info' },
  blocked: { label: 'Blocked', color: 'bg-error' },
  done: { label: 'Done', color: 'bg-success' },
  error: { label: 'Error', color: 'bg-error' },
  not_connected: { label: 'Not Connected', color: 'bg-text-muted' },
}

export function StatusBadge({ status, showLabel = true, size = 'md' }: StatusBadgeProps) {
  const config = statusConfig[status]
  const isActive = ['coding', 'planning', 'designing', 'reviewing'].includes(status)
  const dotSize = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2'

  return (
    <div className="flex items-center gap-2">
      <span className="relative inline-flex">
        {isActive && (
          <span className={cn('absolute inline-flex rounded-full opacity-75 animate-ping', dotSize, config.color)} />
        )}
        <span className={cn('relative inline-flex rounded-full', dotSize, config.color)} />
      </span>
      {showLabel && (
        <span className={cn(
          'text-xs font-medium',
          status === 'idle' || status === 'not_connected' ? 'text-text-tertiary' : 'text-text-secondary'
        )}>
          {config.label}
        </span>
      )}
    </div>
  )
}
