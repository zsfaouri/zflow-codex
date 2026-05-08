import { useEffect, useState } from 'react'
import { Check, X, MessageSquare, FileText, Plus, Minus, RefreshCw } from 'lucide-react'
import { RiskBadge } from '@/components/badges/RiskBadge'
import { useGitStore } from '@/stores/git.store'
import { useProjectStore } from '@/stores/project.store'
import { useTerminalStore } from '@/stores/terminal.store'
import { cn } from '@/lib/cn'

export function ReviewPage() {
  const { files, branch, diff, fetchDiff, refreshAll, loading, commits } = useGitStore()
  const { activeProject } = useProjectStore()
  const { execCommand } = useTerminalStore()
  const [selectedFile, setSelectedFile] = useState<string | null>(null)

  useEffect(() => {
    refreshAll()
  }, [activeProject?.id])

  useEffect(() => {
    if (selectedFile) {
      fetchDiff(selectedFile)
    } else if (files.length > 0) {
      fetchDiff() // full diff
    }
  }, [selectedFile, files.length])

  if (!activeProject) {
    return (
      <div className="max-w-[900px] mx-auto flex flex-col items-center gap-4 mt-12">
        <p className="text-sm text-text-muted">Open a project to review changes.</p>
      </div>
    )
  }

  const risk = files.length > 10 ? 'high' : files.length > 3 ? 'medium' : 'low'
  const totalAdditions = files.reduce((sum, f) => sum + (f.additions || 0), 0)
  const totalDeletions = files.reduce((sum, f) => sum + (f.deletions || 0), 0)

  return (
    <div className="max-w-[900px] mx-auto flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-text-primary">Review Changes</h1>
          <p className="text-sm text-text-tertiary mt-1">
            {branch && <>Branch: {branch} &middot; </>}
            {files.length} file{files.length !== 1 ? 's' : ''} changed
            {totalAdditions > 0 && <> &middot; <span className="text-success">+{totalAdditions}</span></>}
            {totalDeletions > 0 && <> <span className="text-error">-{totalDeletions}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refreshAll()}
            className="p-2 text-text-tertiary hover:text-text-primary transition-colors"
            title="Refresh"
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
          <RiskBadge level={risk} />
        </div>
      </div>

      {files.length === 0 ? (
        <div className="bg-bg-2 border border-border-default rounded-lg p-8 text-center">
          <p className="text-sm text-text-tertiary">No uncommitted changes in this project.</p>
          <p className="text-xs text-text-muted mt-1">Make some changes or switch branches to see diffs here.</p>
        </div>
      ) : (
        <>
          {/* File List */}
          <div className="bg-bg-2 border border-border-default rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-border-default">
              <h3 className="text-xs font-medium text-text-tertiary uppercase tracking-wider">
                Changed Files ({files.length})
              </h3>
            </div>
            <div className="divide-y divide-border-subtle">
              {files.map(file => (
                <button
                  key={file.path}
                  onClick={() => setSelectedFile(selectedFile === file.path ? null : file.path)}
                  className={cn(
                    'w-full flex items-center gap-3 px-4 py-2.5 hover:bg-bg-3 transition-colors text-left',
                    selectedFile === file.path && 'bg-bg-3'
                  )}
                >
                  <FileText className="w-3.5 h-3.5 text-text-muted flex-shrink-0" />
                  <span className="text-sm text-text-secondary font-mono flex-1 truncate">{file.path}</span>
                  <span className={cn(
                    'text-xs px-2 py-0.5 rounded-sm',
                    file.status === 'added' && 'bg-success/10 text-success',
                    file.status === 'modified' && 'bg-accent/10 text-accent',
                    file.status === 'deleted' && 'bg-error/10 text-error',
                  )}>
                    {file.status}
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    {file.additions > 0 && (
                      <span className="text-success flex items-center gap-0.5">
                        <Plus className="w-3 h-3" />{file.additions}
                      </span>
                    )}
                    {file.deletions > 0 && (
                      <span className="text-error flex items-center gap-0.5">
                        <Minus className="w-3 h-3" />{file.deletions}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Diff Preview */}
          {diff && (
            <div className="bg-bg-2 border border-border-default rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border-default flex items-center justify-between">
                <h3 className="text-xs font-medium text-text-tertiary uppercase tracking-wider">
                  {selectedFile ? `Diff: ${selectedFile}` : 'Full Diff'}
                </h3>
                <button
                  onClick={() => navigator.clipboard.writeText(diff)}
                  className="text-xs text-text-tertiary hover:text-text-secondary"
                >
                  Copy
                </button>
              </div>
              <div className="font-mono text-xs leading-[1.8] p-0 max-h-[400px] overflow-y-auto">
                {diff.split('\n').map((line, i) => (
                  <div
                    key={i}
                    className={cn(
                      'px-4 py-0.5',
                      line.startsWith('+') && !line.startsWith('+++') && 'bg-success/5 text-success border-l-2 border-success',
                      line.startsWith('-') && !line.startsWith('---') && 'bg-error/5 text-error border-l-2 border-error',
                      line.startsWith('@@') && 'bg-accent/5 text-accent',
                      line.startsWith('diff') && 'text-text-primary font-semibold bg-bg-3',
                      !line.startsWith('+') && !line.startsWith('-') && !line.startsWith('@@') && !line.startsWith('diff') && 'text-text-tertiary',
                    )}
                  >
                    {line || ' '}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={() => {
                if (activeProject) {
                  execCommand('git add -A && git commit -m "auto-commit via ZFLOW Brain"', activeProject.path)
                }
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-success/10 border border-success/30 text-success hover:bg-success/20 text-sm font-medium transition-colors"
            >
              <Check className="w-4 h-4" /> Stage & Commit
            </button>
            <button
              onClick={() => {
                if (activeProject) {
                  execCommand('git checkout -- .', activeProject.path)
                }
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-error/10 border border-error/30 text-error hover:bg-error/20 text-sm font-medium transition-colors"
            >
              <X className="w-4 h-4" /> Discard All
            </button>
            <button
              onClick={() => refreshAll()}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-bg-3 border border-border-default text-text-secondary hover:text-text-primary text-sm transition-colors"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
          </div>
        </>
      )}

      {/* Recent Commits */}
      {commits.length > 0 && (
        <div className="bg-bg-2 border border-border-default rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-border-default">
            <h3 className="text-xs font-medium text-text-tertiary uppercase tracking-wider">
              Recent Commits
            </h3>
          </div>
          <div className="divide-y divide-border-subtle">
            {commits.slice(0, 5).map(c => (
              <div key={c.hash} className="px-4 py-2.5 flex items-center gap-3">
                <span className="text-xs text-accent font-mono">{c.hashShort}</span>
                <span className="text-sm text-text-secondary flex-1 truncate">{c.message}</span>
                <span className="text-xs text-text-muted">{c.author}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
