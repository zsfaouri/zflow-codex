import { create } from 'zustand'
import { fsApi } from '@/lib/api'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  size?: number
  children?: FileNode[]
}

interface FSStore {
  tree: FileNode[]
  stats: { files: number; directories: number; totalSize: number } | null
  loading: boolean
  error: string | null
  recentChanges: { event: string; path: string; timestamp: number }[]

  fetchTree: (depth?: number) => Promise<void>
  fetchStats: () => Promise<void>
  addChange: (event: string, path: string) => void
  clearChanges: () => void
}

export const useFilesystemStore = create<FSStore>((set, get) => ({
  tree: [],
  stats: null,
  loading: false,
  error: null,
  recentChanges: [],

  fetchTree: async (depth = 3) => {
    set({ loading: true, error: null })
    try {
      const tree = await fsApi.tree(depth)
      set({ tree, loading: false })
    } catch (err: any) {
      set({ error: err.message, loading: false })
    }
  },

  fetchStats: async () => {
    try {
      const stats = await fsApi.stats()
      set({ stats })
    } catch {}
  },

  addChange: (event: string, path: string) => {
    set(s => ({
      recentChanges: [
        { event, path, timestamp: Date.now() },
        ...s.recentChanges.slice(0, 49), // Keep last 50
      ],
    }))
  },

  clearChanges: () => set({ recentChanges: [] }),
}))
