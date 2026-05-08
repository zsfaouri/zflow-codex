const BASE = '/api'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(body.error || res.statusText)
  }
  return res.json()
}

// ── Project API ──────────────────────────────────────────────────
export const projectApi = {
  list: () => request<any[]>('/projects'),
  getActive: () => request<any | null>('/projects/active'),
  create: (name: string, path: string) =>
    request<any>('/projects', { method: 'POST', body: JSON.stringify({ name, path }) }),
  open: (id: string) => request<any>(`/projects/${id}/open`, { method: 'POST' }),
  close: () => request<any>('/projects/close', { method: 'POST' }),
  delete: (id: string) => request<any>(`/projects/${id}`, { method: 'DELETE' }),
  update: (id: string, data: any) =>
    request<any>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
}

// ── Git API ─────────────────────────────────────────────────────
export const gitApi = {
  status: () => request<any>('/git/status'),
  diff: (file?: string, staged = false) =>
    request<{ diff: string }>(`/git/diff?${new URLSearchParams({ ...(file ? { file } : {}), staged: String(staged) })}`),
  diffSummary: () => request<any>('/git/diff-summary'),
  log: (count = 20) => request<any>(`/git/log?count=${count}`),
  changedFiles: () => request<any[]>('/git/changed-files'),
  branches: () => request<any>('/git/branches'),
}

// ── Filesystem API ──────────────────────────────────────────────
export const fsApi = {
  tree: (depth = 3) => request<any[]>(`/fs/tree?depth=${depth}`),
  read: (path: string) => request<any>(`/fs/read?path=${encodeURIComponent(path)}`),
  stats: () => request<any>('/fs/stats'),
}

// ── Memory API ──────────────────────────────────────────────────
export const memoryApi = {
  list: (params?: { category?: string; search?: string; project?: string }) => {
    const qs = new URLSearchParams()
    if (params?.category) qs.set('category', params.category)
    if (params?.search) qs.set('search', params.search)
    if (params?.project) qs.set('project', params.project)
    return request<any[]>(`/memory?${qs}`)
  },
  create: (item: { category: string; content: string; source: string; project?: string; pinned?: boolean }) =>
    request<any>('/memory', { method: 'POST', body: JSON.stringify(item) }),
  update: (id: string, data: any) =>
    request<any>(`/memory/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request<any>(`/memory/${id}`, { method: 'DELETE' }),
}

// ── Agent API ───────────────────────────────────────────────────
export const agentApi = {
  list: () => request<any[]>('/agent'),
  get: (id: string) => request<any>(`/agent/${id}`),
  detect: () => request<any[]>('/agent/detect', { method: 'POST' }),
  sendTask: (prompt: string, model = 'claude-code') =>
    request<any>('/agent/task', { method: 'POST', body: JSON.stringify({ prompt, model }) }),
  stopTask: () => request<any>('/agent/stop', { method: 'POST' }),
}

// ── Chat API ───────────────────────────────────────────────────
export const chatApi = {
  status: () => request<{ hasApiKey: boolean; defaultModel: string }>('/chat/status'),
  setApiKey: (apiKey: string) =>
    request<any>('/chat/api-key', { method: 'POST', body: JSON.stringify({ apiKey }) }),
  setModel: (model: string) =>
    request<any>('/chat/model', { method: 'POST', body: JSON.stringify({ model }) }),
  listSessions: () => request<any[]>('/chat/sessions'),
  getSession: (id: string) => request<any>(`/chat/sessions/${id}`),
  createSession: (data?: { title?: string; model?: string; systemPrompt?: string }) =>
    request<any>('/chat/sessions', { method: 'POST', body: JSON.stringify(data || {}) }),
  deleteSession: (id: string) =>
    request<any>(`/chat/sessions/${id}`, { method: 'DELETE' }),
  sendMessage: (sessionId: string, message: string) =>
    request<any>(`/chat/sessions/${sessionId}/message`, { method: 'POST', body: JSON.stringify({ message }) }),
}

// ── Brain API ────────────────────────────────────────────────────
export const brainApi = {
  sendMessage: (message: string) =>
    request<any>('/brain/message', { method: 'POST', body: JSON.stringify({ message }) }),
  monitor: (terminalOutput: string) =>
    request<any>('/brain/monitor', { method: 'POST', body: JSON.stringify({ terminalOutput }) }),
  getSession: () => request<any>('/brain/session'),
  reset: () => request<any>('/brain/reset', { method: 'POST' }),
}

// ── Settings API ────────────────────────────────────────────────
export const settingsApi = {
  get: () => request<any>('/settings'),
  update: (data: Partial<any>) =>
    request<any>('/settings', { method: 'PATCH', body: JSON.stringify(data) }),
}

// ── Health ──────────────────────────────────────────────────────
export const healthApi = {
  check: () => request<{ status: string; version: string; home: string }>('/health'),
}
