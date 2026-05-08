import { Shield, AlertTriangle, CheckCircle, XCircle, Download, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/cn'

// MCP tools are future functionality — using static data for now
// but no longer importing from mock.ts
const mcpTools = [
  {
    id: 'mcp-filesystem',
    name: 'Filesystem',
    description: 'Read, write, and watch files in project directory',
    status: 'connected' as const,
    permissions: [
      { name: 'read', granted: true },
      { name: 'write', granted: true },
      { name: 'watch', granted: true },
    ],
    credentialStatus: 'valid' as const,
    lastUsed: 'now',
    lastUsedBy: 'claude-code',
  },
  {
    id: 'mcp-terminal',
    name: 'Terminal',
    description: 'Execute commands in project shell',
    status: 'connected' as const,
    permissions: [
      { name: 'exec', granted: true },
      { name: 'spawn', granted: true },
    ],
    credentialStatus: 'valid' as const,
    lastUsed: 'now',
    lastUsedBy: 'claude-code',
  },
  {
    id: 'mcp-git',
    name: 'Git',
    description: 'Source control operations — status, diff, commit, branch',
    status: 'connected' as const,
    permissions: [
      { name: 'read', granted: true },
      { name: 'write', granted: true },
    ],
    credentialStatus: 'valid' as const,
    lastUsed: 'recently',
    lastUsedBy: 'system',
  },
  {
    id: 'mcp-browser',
    name: 'Browser',
    description: 'Headless browser for testing and screenshots',
    status: 'not_installed' as const,
    permissions: [
      { name: 'navigate', granted: false },
      { name: 'screenshot', granted: false },
    ],
    credentialStatus: 'missing' as const,
  },
  {
    id: 'mcp-database',
    name: 'Database',
    description: 'Query and manage local databases',
    status: 'not_installed' as const,
    permissions: [
      { name: 'query', granted: false },
      { name: 'migrate', granted: false },
    ],
    credentialStatus: 'missing' as const,
  },
]

export function MCPPage() {
  const connected = mcpTools.filter(t => t.status === 'connected')
  const notInstalled = mcpTools.filter(t => t.status !== 'connected')

  return (
    <div className="max-w-[800px] mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text-primary">MCP Tools</h1>
        <button className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 transition-colors">
          <RefreshCw className="w-3 h-3" /> Scan Tools
        </button>
      </div>

      {/* Security Notice */}
      <div className="bg-warning/5 border border-warning/20 rounded-lg p-3 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm text-text-secondary">All MCP tools require explicit permission grants. Agents cannot access tools outside their approved scope.</p>
        </div>
      </div>

      {/* Connected */}
      {connected.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium text-text-tertiary uppercase tracking-wider">Connected ({connected.length})</h2>
          {connected.map(tool => (
            <MCPToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      )}

      {/* Not Installed */}
      {notInstalled.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium text-text-tertiary uppercase tracking-wider mt-2">Available ({notInstalled.length})</h2>
          {notInstalled.map(tool => (
            <MCPToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  )
}

function MCPToolCard({ tool }: { tool: typeof mcpTools[number] }) {
  const isConnected = tool.status === 'connected'

  return (
    <div className={cn(
      'bg-bg-2 border rounded-lg p-4',
      isConnected ? 'border-border-default' : 'border-warning/30'
    )}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className={cn(
            'w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold',
            isConnected ? 'bg-success/10 text-success' : 'bg-bg-4 text-text-muted'
          )}>
            {tool.name.charAt(0)}
          </div>
          <div>
            <span className="text-sm font-semibold text-text-primary">{tool.name}</span>
            <p className="text-xs text-text-tertiary">{tool.description}</p>
          </div>
        </div>
        <span className={cn(
          'text-xs px-2 py-0.5 rounded-sm',
          isConnected ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'
        )}>
          {isConnected ? 'Connected' : 'Not Installed'}
        </span>
      </div>

      {/* Permissions */}
      <div className="flex flex-wrap gap-2 mb-3">
        {tool.permissions.map(perm => (
          <span key={perm.name} className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-sm bg-bg-3 border border-border-subtle">
            {perm.granted ? (
              <CheckCircle className="w-3 h-3 text-success" />
            ) : (
              <XCircle className="w-3 h-3 text-text-muted" />
            )}
            <span className={perm.granted ? 'text-text-secondary' : 'text-text-muted'}>{perm.name}</span>
          </span>
        ))}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-2 border-t border-border-subtle">
        {isConnected ? (
          <>
            <div className="flex items-center gap-1 text-xs text-text-tertiary">
              <Shield className="w-3 h-3" />
              <span>Status: {tool.credentialStatus}</span>
            </div>
            <span className="text-xs text-text-tertiary">Used {tool.lastUsed} by {tool.lastUsedBy}</span>
          </>
        ) : (
          <button className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-accent hover:bg-accent/20 transition-colors">
            <Download className="w-3 h-3" /> Install
          </button>
        )}
      </div>
    </div>
  )
}
