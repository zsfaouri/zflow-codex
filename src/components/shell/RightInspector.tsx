import { useLayoutStore } from '@/stores/layout.store'
import { useAgentStore } from '@/stores/agent.store'
import { useGitStore } from '@/stores/git.store'
import { useFilesystemStore } from '@/stores/filesystem.store'
import { RiskBadge } from '@/components/badges/RiskBadge'

export function RightInspector() {
  const { inspectorOpen } = useLayoutStore()
  const { agents, taskRunning } = useAgentStore()
  const { files: changedFiles, branch } = useGitStore()
  const { recentChanges } = useFilesystemStore()

  if (!inspectorOpen) return null

  const activeAgent = agents.find(a => ['coding', 'planning', 'reviewing'].includes(a.status))
  const risk = changedFiles.length > 10 ? 'high' : changedFiles.length > 3 ? 'medium' : 'low'

  return (
    <aside className="w-[300px] bg-bg-1 border-l border-border-default p-4 overflow-y-auto flex flex-col gap-5">
      {/* Active Agent */}
      <Section title="Active Agent">
        {activeAgent ? (
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full animate-pulse-slow"
              style={{ backgroundColor: activeAgent.color }}
            />
            <span className="text-sm text-text-primary">{activeAgent.name}</span>
            <span className="text-xs text-text-tertiary ml-auto">{activeAgent.status}</span>
          </div>
        ) : (
          <p className="text-xs text-text-muted">No agent active</p>
        )}
        {activeAgent?.currentTask && (
          <p className="text-xs text-text-tertiary mt-1 truncate">{activeAgent.currentTask}</p>
        )}
      </Section>

      {/* Branch */}
      {branch && (
        <Section title="Git Branch">
          <p className="text-sm text-accent font-mono">{branch}</p>
        </Section>
      )}

      {/* Change Risk */}
      <Section title="Risk Level">
        <RiskBadge level={risk} />
        <p className="text-xs text-text-tertiary mt-2">
          {changedFiles.length} file{changedFiles.length !== 1 ? 's' : ''} changed
        </p>
      </Section>

      {/* Changed Files */}
      {changedFiles.length > 0 && (
        <Section title={`Pending Changes (${changedFiles.length})`}>
          <div className="flex flex-col gap-1.5">
            {changedFiles.slice(0, 5).map(f => (
              <p key={f.path} className="text-xs text-text-secondary font-mono truncate">
                {f.path}
              </p>
            ))}
            {changedFiles.length > 5 && (
              <p className="text-xs text-text-muted">+{changedFiles.length - 5} more</p>
            )}
          </div>
        </Section>
      )}

      {/* Recent File Activity */}
      {recentChanges.length > 0 && (
        <Section title="File Activity">
          <div className="flex flex-col gap-2">
            {recentChanges.slice(0, 5).map((change, i) => (
              <div key={i}>
                <p className="text-xs text-text-tertiary">{change.event}</p>
                <p className="text-xs text-text-secondary mt-0.5 font-mono truncate">{change.path}</p>
              </div>
            ))}
          </div>
        </Section>
      )}
    </aside>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pb-4 border-b border-border-subtle last:border-0">
      <h3 className="text-xs font-medium text-text-tertiary uppercase tracking-wider mb-2">{title}</h3>
      {children}
    </div>
  )
}
