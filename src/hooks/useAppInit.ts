import { useEffect, useRef } from 'react'
import { zflowWS } from '@/lib/ws'
import { useProjectStore } from '@/stores/project.store'
import { useAgentStore } from '@/stores/agent.store'
import { useGitStore } from '@/stores/git.store'
import { useFilesystemStore } from '@/stores/filesystem.store'
import { useMemoryStore } from '@/stores/memory.store'
import { initTerminalWS } from '@/stores/terminal.store'
import { useBrainStore } from '@/stores/brain.store'
import { brainApi } from '@/lib/api'

export function useAppInit() {
  const initialized = useRef(false)

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true

    // Connect WebSocket
    zflowWS.connect()

    // Initialize terminal WS handlers
    initTerminalWS()

    // Wire up filesystem change events
    zflowWS.on('fs:change', (msg) => {
      useFilesystemStore.getState().addChange(msg.event, msg.path)
      // Auto-refresh git status on file changes
      useGitStore.getState().fetchStatus()
      useGitStore.getState().fetchChangedFiles()
    })

    // Wire up agent status updates
    zflowWS.on('agent:status', (msg) => {
      if (msg.agent) {
        useAgentStore.getState().updateAgent(msg.agent.id, msg.agent)
      }
    })

    zflowWS.on('agent:output', (msg) => {
      useAgentStore.getState().appendOutput(msg.data)
      // Forward to brain build output
      useBrainStore.getState().appendBuildOutput(msg.data)
    })

    zflowWS.on('agent:task-complete', () => {
      useAgentStore.setState({ taskRunning: false })
      useBrainStore.getState().setBuilding(false)
      // Refresh git after agent completes
      useGitStore.getState().refreshAll()
      // Ask brain to review the completed output
      const output = useBrainStore.getState().buildOutput
      if (output) {
        brainApi.monitor(output).then(result => {
          if (result?.message) {
            useBrainStore.setState(s => ({
              messages: [...s.messages, { role: 'assistant', content: result.message, action: result.action }],
            }))
          }
          if (result?.done?.url) {
            useBrainStore.getState().setPreviewUrl(result.done.url)
          }
        }).catch(() => {})
      }
    })

    // Auto-sync project when brain auto-creates one
    zflowWS.on('project:opened', (msg) => {
      if (msg.project) {
        useProjectStore.setState({ activeProject: msg.project })
      }
    })

    // Brain WS events
    zflowWS.on('brain:building', () => {
      useBrainStore.getState().setBuilding(true)
    })

    zflowWS.on('brain:done', (msg) => {
      useBrainStore.getState().setBuilding(false)
      if (msg.url) useBrainStore.getState().setPreviewUrl(msg.url)
    })

    zflowWS.on('brain:reset', () => {
      useBrainStore.setState({ messages: [], phase: 'scoping', buildOutput: '', previewUrl: '' })
    })

    // Fetch initial data
    loadInitialData()
    useBrainStore.getState().loadSession()

    return () => {
      zflowWS.disconnect()
    }
  }, [])
}

async function loadInitialData() {
  try {
    // Load projects list
    await useProjectStore.getState().fetchProjects()
    await useProjectStore.getState().fetchActive()

    // Load agents
    await useAgentStore.getState().fetchAgents()

    // If there's an active project, load its data
    const active = useProjectStore.getState().activeProject
    if (active) {
      await Promise.all([
        useGitStore.getState().refreshAll(),
        useFilesystemStore.getState().fetchTree(),
        useFilesystemStore.getState().fetchStats(),
        useMemoryStore.getState().fetchItems(),
      ])
    }
  } catch (err) {
    console.error('[init] Failed to load initial data:', err)
  }
}
