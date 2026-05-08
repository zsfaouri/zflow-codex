import { ChevronDown, ChevronRight, Edit3, FolderTree, Loader2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProjectStore } from '@/stores/project.store'
import { useFilesystemStore } from '@/stores/filesystem.store'
import { useGitStore } from '@/stores/git.store'
import { useBrainStore } from '@/stores/brain.store'
import { cn } from '@/lib/cn'

export function ScopePage() {
  const { activeProject } = useProjectStore()
  const { tree, stats, fetchTree, fetchStats } = useFilesystemStore()
  const { branch, commits } = useGitStore()
  const { sendMessage: sendBrainMessage } = useBrainStore()
  const navigate = useNavigate()
  const [syncing, setSyncing] = useState(false)

  useEffect(() => {
    if (activeProject) {
      fetchTree()
      fetchStats()
    }
  }, [activeProject?.id])

  async function syncBrain() {
    if (!activeProject || syncing) return
    setSyncing(true)
    try {
      const fileList = tree.slice(0, 30).map((n: any) => `  ${n.type === 'directory' ? '📁' : '📄'} ${n.name}`).join('\n')
      const commitList = commits.slice(0, 5).map((c: any) => `  ${c.hashShort} ${c.message}`).join('\n')
      const scopeText = [
        `Analyze the scope of my project "${activeProject.name}".`,
        `Path: ${activeProject.path}`,
        branch ? `Git branch: ${branch}` : '',
        stats ? `Size: ${stats.files} files, ${stats.directories} directories` : '',
        fileList ? `\nFile structure:\n${fileList}` : '',
        commitList ? `\nRecent commits:\n${commitList}` : '',
        '\nBased on this, tell me: what is this project building, what appears to be done, what seems incomplete, and what should I focus on next?',
      ].filter(Boolean).join('\n')
      await sendBrainMessage(scopeText)
      navigate('/')
    } catch {
      setSyncing(false)
    }
  }

  if (!activeProject) {
    return (
      <div className="max-w-[900px] mx-auto flex flex-col items-center gap-4 mt-12">
        <FolderTree className="w-8 h-8 text-text-muted" />
        <p className="text-sm text-text-muted">Open a project to view its scope.</p>
      </div>
    )
  }

  return (
    <div className="max-w-[900px] mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text-primary">Project Scope</h1>
        <div className="flex gap-2">
          <button className="text-xs px-3 py-1.5 rounded-md bg-bg-3 border border-border-default text-text-secondary hover:text-text-primary transition-colors">
            Edit All
          </button>
          <button
            onClick={syncBrain}
            disabled={syncing}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 transition-colors disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
            {syncing ? 'Analyzing...' : 'Sync Brain'}
          </button>
        </div>
      </div>

      <ScopeSection title="Project Info" defaultOpen>
        <div className="flex flex-col gap-2">
          <p className="text-sm text-text-secondary">
            <span className="text-text-tertiary">Name:</span> {activeProject.name}
          </p>
          <p className="text-sm text-text-secondary font-mono">
            <span className="text-text-tertiary font-sans">Path:</span> {activeProject.path}
          </p>
          {branch && (
            <p className="text-sm text-text-secondary">
              <span className="text-text-tertiary">Branch:</span>{' '}
              <span className="text-accent font-mono">{branch}</span>
            </p>
          )}
          {stats && (
            <p className="text-sm text-text-secondary">
              <span className="text-text-tertiary">Stats:</span>{' '}
              {stats.files} files, {stats.directories} dirs
              {stats.totalSize && <>, {formatSize(stats.totalSize)}</>}
            </p>
          )}
        </div>
      </ScopeSection>

      {/* File Tree */}
      <ScopeSection title={`File Tree (${stats?.files || 0} files)`} defaultOpen>
        {tree.length === 0 ? (
          <p className="text-sm text-text-muted">Loading file tree...</p>
        ) : (
          <div className="flex flex-col gap-0.5 max-h-[300px] overflow-y-auto">
            {tree.map((node, i) => (
              <FileTreeNode key={i} node={node} depth={0} />
            ))}
          </div>
        )}
      </ScopeSection>

      {/* Recent Commits */}
      {commits.length > 0 && (
        <ScopeSection title="Recent Activity" defaultOpen>
          <div className="flex flex-col gap-2">
            {commits.slice(0, 8).map(c => (
              <div key={c.hash} className="flex items-center gap-3 py-1">
                <span className="text-xs text-accent font-mono w-16 flex-shrink-0">{c.hashShort}</span>
                <span className="text-sm text-text-secondary flex-1 truncate">{c.message}</span>
                <span className="text-xs text-text-muted flex-shrink-0">{c.author}</span>
              </div>
            ))}
          </div>
        </ScopeSection>
      )}

      <ScopeSection title="Open Questions">
        <div className="flex flex-col gap-2">
          {[
            'How should agents resolve conflicts with each other?',
            'What granularity for rollbacks — file, task, or commit?',
            'Should auto-approve be allowed for low-risk changes?',
          ].map((q, i) => (
            <div key={i} className="flex items-start gap-2 text-sm text-text-secondary">
              <span className="text-warning font-medium">?</span>
              <span>{q}</span>
            </div>
          ))}
        </div>
      </ScopeSection>
    </div>
  )
}

function FileTreeNode({ node, depth }: { node: any; depth: number }) {
  const [open, setOpen] = useState(depth < 1)
  const isDir = node.type === 'directory'

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-1.5 py-0.5 px-2 rounded-sm hover:bg-bg-3 cursor-default text-xs',
          isDir ? 'text-text-secondary' : 'text-text-tertiary'
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => isDir && setOpen(!open)}
      >
        {isDir ? (
          open ? <ChevronDown className="w-3 h-3 text-text-muted" /> : <ChevronRight className="w-3 h-3 text-text-muted" />
        ) : (
          <span className="w-3" />
        )}
        <span className={cn('font-mono', isDir && 'font-medium')}>{node.name}</span>
      </div>
      {isDir && open && node.children?.map((child: any, i: number) => (
        <FileTreeNode key={i} node={child} depth={depth + 1} />
      ))}
    </div>
  )
}

function ScopeSection({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="bg-bg-2 border border-border-default rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-bg-3 transition-colors"
      >
        <div className="flex items-center gap-2">
          {open ? <ChevronDown className="w-3.5 h-3.5 text-text-tertiary" /> : <ChevronRight className="w-3.5 h-3.5 text-text-tertiary" />}
          <span className="text-sm font-medium text-text-primary">{title}</span>
        </div>
        <Edit3 className="w-3.5 h-3.5 text-text-muted hover:text-text-tertiary" />
      </button>
      {open && (
        <div className="px-4 pb-4">
          {children}
        </div>
      )}
    </div>
  )
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
