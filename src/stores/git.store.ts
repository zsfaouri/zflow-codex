import { create } from 'zustand'
import { gitApi } from '@/lib/api'

interface GitFile {
  path: string
  status: 'added' | 'modified' | 'deleted'
  staged: boolean
  additions: number
  deletions: number
}

interface GitCommit {
  hash: string
  hashShort: string
  message: string
  author: string
  email: string
  date: string
}

interface GitState {
  branch: string | null
  isGitRepo: boolean
  isClean: boolean
  ahead: number
  behind: number
  files: GitFile[]
  commits: GitCommit[]
  diff: string
  loading: boolean
  error: string | null

  fetchStatus: () => Promise<void>
  fetchChangedFiles: () => Promise<void>
  fetchLog: (count?: number) => Promise<void>
  fetchDiff: (file?: string, staged?: boolean) => Promise<void>
  refreshAll: () => Promise<void>
}

export const useGitStore = create<GitState>((set, get) => ({
  branch: null,
  isGitRepo: true,
  isClean: true,
  ahead: 0,
  behind: 0,
  files: [],
  commits: [],
  diff: '',
  loading: false,
  error: null,

  fetchStatus: async () => {
    try {
      const status = await gitApi.status()
      set({
        branch: status.branch,
        isGitRepo: status.isGitRepo !== false,
        isClean: status.isClean ?? true,
        ahead: status.ahead ?? 0,
        behind: status.behind ?? 0,
      })
    } catch (err: any) {
      set({ error: err.message })
    }
  },

  fetchChangedFiles: async () => {
    try {
      const files = await gitApi.changedFiles()
      set({ files })
    } catch (err: any) {
      set({ error: err.message, files: [] })
    }
  },

  fetchLog: async (count = 20) => {
    try {
      const data = await gitApi.log(count)
      set({ commits: data.commits || [] })
    } catch (err: any) {
      set({ error: err.message, commits: [] })
    }
  },

  fetchDiff: async (file?: string, staged = false) => {
    try {
      const data = await gitApi.diff(file, staged)
      set({ diff: data.diff || '' })
    } catch (err: any) {
      set({ error: err.message, diff: '' })
    }
  },

  refreshAll: async () => {
    set({ loading: true })
    await Promise.all([
      get().fetchStatus(),
      get().fetchChangedFiles(),
      get().fetchLog(),
    ])
    set({ loading: false })
  },
}))
