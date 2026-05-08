import { cn } from '@/lib/cn'

interface RiskBadgeProps {
  level: 'low' | 'medium' | 'high'
}

const riskStyles = {
  low: 'bg-success/10 text-success border-success/30',
  medium: 'bg-warning/10 text-warning border-warning/30',
  high: 'bg-error/10 text-error border-error/30',
}

export function RiskBadge({ level }: RiskBadgeProps) {
  return (
    <span className={cn(
      'inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium border',
      riskStyles[level]
    )}>
      {level.charAt(0).toUpperCase() + level.slice(1)}
    </span>
  )
}
