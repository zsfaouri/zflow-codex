import { create } from 'zustand'
import { brainApi } from '@/lib/api'

export interface BrainMessage {
  role: 'user' | 'assistant'
  content: string
  action?: string | null
}

interface BrainStore {
  messages: BrainMessage[]
  phase: 'scoping' | 'confirmed' | 'building' | 'done'
  sending: boolean
  error: string | null
  isBuilding: boolean
  buildOutput: string
  previewUrl: string
  hasApiKey: boolean

  loadSession: () => Promise<void>
  sendMessage: (text: string) => Promise<void>
  appendBuildOutput: (text: string) => void
  setPreviewUrl: (url: string) => void
  setBuilding: (v: boolean) => void
  reset: () => Promise<void>
  clearError: () => void
  setHasApiKey: (v: boolean) => void
}

export const useBrainStore = create<BrainStore>((set, get) => ({
  messages: [],
  phase: 'scoping',
  sending: false,
  error: null,
  isBuilding: false,
  buildOutput: '',
  previewUrl: '',
  hasApiKey: false,

  loadSession: async () => {
    try {
      const session = await brainApi.getSession()
      set({
        messages: session.messages || [],
        phase: session.phase || 'scoping',
      })
    } catch {}
  },

  sendMessage: async (text: string) => {
    set(s => ({
      sending: true,
      error: null,
      messages: [...s.messages, { role: 'user', content: text }],
    }))

    try {
      const result = await brainApi.sendMessage(text)

      set(s => ({
        sending: false,
        phase: result.phase || s.phase,
        messages: [
          ...s.messages,
          { role: 'assistant', content: result.message, action: result.action },
        ],
      }))

      if (result.action === 'build' || result.action === 'fix') {
        set({ isBuilding: true, buildOutput: result.action === 'build' ? '' : get().buildOutput })
      }

      if (result.action === 'done' && result.done?.url) {
        set({ previewUrl: result.done.url, isBuilding: false })
      }
    } catch (err: any) {
      set(s => ({
        sending: false,
        error: err.message,
        messages: s.messages.slice(0, -1),
      }))
    }
  },

  appendBuildOutput: (text: string) => {
    set(s => {
      const newOutput = s.buildOutput + text
      // Auto-detect localhost URL from terminal output
      const urlMatch = newOutput.match(/https?:\/\/localhost:\d+/g)
      const previewUrl = urlMatch ? urlMatch[urlMatch.length - 1] : s.previewUrl
      return { buildOutput: newOutput, previewUrl }
    })
  },

  setPreviewUrl: (url: string) => set({ previewUrl: url }),

  setBuilding: (v: boolean) => set({ isBuilding: v }),

  reset: async () => {
    await brainApi.reset()
    set({
      messages: [],
      phase: 'scoping',
      isBuilding: false,
      buildOutput: '',
      previewUrl: '',
      error: null,
    })
  },

  clearError: () => set({ error: null }),

  setHasApiKey: (v: boolean) => set({ hasApiKey: v }),
}))
