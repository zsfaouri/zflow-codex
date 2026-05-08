import { useState, useEffect } from 'react'
import { Loader2, Check } from 'lucide-react'
import { settingsApi } from '@/lib/api'
import { cn } from '@/lib/cn'

const tabs = ['General', 'Agents', 'Security', 'Appearance'] as const

type Settings = {
  autoSave: boolean
  notifications: boolean
  sessionTimeoutMinutes: number
  autoApproveLowRisk: boolean
  parallelAgents: boolean
  maxConcurrentTasks: number
  agentMemorySharing: boolean
  requireApprovalForWrites: boolean
  requireApprovalForInstalls: boolean
  networkAccess: boolean
  gitPush: boolean
  theme: 'dark' | 'light' | 'system'
  fontSize: 'small' | 'medium' | 'large'
  compactMode: boolean
  showInspector: boolean
}

const DEFAULTS: Settings = {
  autoSave: true,
  notifications: true,
  sessionTimeoutMinutes: 30,
  autoApproveLowRisk: false,
  parallelAgents: true,
  maxConcurrentTasks: 2,
  agentMemorySharing: true,
  requireApprovalForWrites: true,
  requireApprovalForInstalls: true,
  networkAccess: false,
  gitPush: false,
  theme: 'dark',
  fontSize: 'medium',
  compactMode: false,
  showInspector: true,
}

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<string>('General')
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    settingsApi.get()
      .then(s => setSettings({ ...DEFAULTS, ...s }))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  async function update(patch: Partial<Settings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    setSaving(true)
    setSaved(false)
    try {
      await settingsApi.update(patch)
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    } catch {}
    setSaving(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="w-4 h-4 animate-spin text-text-muted" />
      </div>
    )
  }

  return (
    <div className="max-w-[700px] mx-auto flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-text-primary">Settings</h1>
        {(saving || saved) && (
          <span className="flex items-center gap-1.5 text-xs text-text-tertiary">
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3 text-success" />}
            {saving ? 'Saving…' : 'Saved'}
          </span>
        )}
      </div>

      <div className="flex gap-1 border-b border-border-default">
        {tabs.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-4 py-2 text-sm transition-colors border-b-2 -mb-px',
              activeTab === tab
                ? 'text-text-primary border-accent'
                : 'text-text-tertiary border-transparent hover:text-text-secondary'
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === 'General' && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <SettingRow label="Auto-save" description="Save project state automatically">
            <Toggle on={settings.autoSave} onChange={v => update({ autoSave: v })} />
          </SettingRow>
          <SettingRow label="Notifications" description="Show desktop notifications for agent events">
            <Toggle on={settings.notifications} onChange={v => update({ notifications: v })} />
          </SettingRow>
          <SettingRow label="Session timeout" description="Disconnect idle agents after">
            <select
              value={settings.sessionTimeoutMinutes}
              onChange={e => update({ sessionTimeoutMinutes: parseInt(e.target.value) })}
              className="bg-bg-3 border border-border-default rounded-md px-3 py-1.5 text-sm text-text-primary outline-none"
            >
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
              <option value={0}>Never</option>
            </select>
          </SettingRow>
        </div>
      )}

      {activeTab === 'Agents' && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <SettingRow label="Auto-approve low-risk" description="Automatically approve changes with low risk score">
            <Toggle on={settings.autoApproveLowRisk} onChange={v => update({ autoApproveLowRisk: v })} />
          </SettingRow>
          <SettingRow label="Parallel agents" description="Allow multiple agents to work simultaneously">
            <Toggle on={settings.parallelAgents} onChange={v => update({ parallelAgents: v })} />
          </SettingRow>
          <SettingRow label="Max concurrent tasks" description="Limit parallel agent work">
            <select
              value={settings.maxConcurrentTasks}
              onChange={e => update({ maxConcurrentTasks: parseInt(e.target.value) })}
              className="bg-bg-3 border border-border-default rounded-md px-3 py-1.5 text-sm text-text-primary outline-none"
            >
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={5}>5</option>
              <option value={99}>Unlimited</option>
            </select>
          </SettingRow>
          <SettingRow label="Agent memory sharing" description="Allow agents to read each other's context">
            <Toggle on={settings.agentMemorySharing} onChange={v => update({ agentMemorySharing: v })} />
          </SettingRow>
        </div>
      )}

      {activeTab === 'Security' && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <SettingRow label="Require approval for writes" description="All file writes need manual approval">
            <Toggle on={settings.requireApprovalForWrites} onChange={v => update({ requireApprovalForWrites: v })} />
          </SettingRow>
          <SettingRow label="Require approval for installs" description="Package installations need approval">
            <Toggle on={settings.requireApprovalForInstalls} onChange={v => update({ requireApprovalForInstalls: v })} />
          </SettingRow>
          <SettingRow label="Network access" description="Allow agents to make HTTP requests">
            <Toggle on={settings.networkAccess} onChange={v => update({ networkAccess: v })} />
          </SettingRow>
          <SettingRow label="Git push" description="Allow agents to push to remote">
            <Toggle on={settings.gitPush} onChange={v => update({ gitPush: v })} />
          </SettingRow>
        </div>
      )}

      {activeTab === 'Appearance' && (
        <div className="bg-bg-2 border border-border-default rounded-lg p-4">
          <SettingRow label="Theme" description="Interface color scheme">
            <select
              value={settings.theme}
              onChange={e => update({ theme: e.target.value as any })}
              className="bg-bg-3 border border-border-default rounded-md px-3 py-1.5 text-sm text-text-primary outline-none"
            >
              <option value="dark">Dark (Default)</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </SettingRow>
          <SettingRow label="Font size" description="Base text size">
            <select
              value={settings.fontSize}
              onChange={e => update({ fontSize: e.target.value as any })}
              className="bg-bg-3 border border-border-default rounded-md px-3 py-1.5 text-sm text-text-primary outline-none"
            >
              <option value="small">Small (11px)</option>
              <option value="medium">Medium (13px)</option>
              <option value="large">Large (15px)</option>
            </select>
          </SettingRow>
          <SettingRow label="Compact mode" description="Reduce spacing throughout the UI">
            <Toggle on={settings.compactMode} onChange={v => update({ compactMode: v })} />
          </SettingRow>
          <SettingRow label="Inspector panel" description="Show right inspector by default">
            <Toggle on={settings.showInspector} onChange={v => update({ showInspector: v })} />
          </SettingRow>
        </div>
      )}
    </div>
  )
}

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border-subtle last:border-0">
      <div>
        <p className="text-sm text-text-primary">{label}</p>
        {description && <p className="text-xs text-text-tertiary mt-0.5">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={cn(
        'w-9 h-5 rounded-full transition-colors relative flex-shrink-0',
        on ? 'bg-accent' : 'bg-bg-4'
      )}
    >
      <span className={cn(
        'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform',
        on ? 'translate-x-4' : 'translate-x-0.5'
      )} />
    </button>
  )
}
