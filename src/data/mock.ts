import type { Agent, Project, Feature, Milestone, ReviewItem, MCPTool, MemoryItem, TerminalLine } from '@/types'

export const mockAgents: Agent[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT Brain',
    role: 'Strategic planning, scope definition, decisions',
    color: '#10A37F',
    status: 'idle',
    lastOutput: 'Defined acceptance criteria for Review screen',
    sessionDuration: '2h 14m',
    permissions: ['Plan', 'Decide', 'Delegate'],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    role: 'Code generation, terminal execution, testing',
    color: '#D97706',
    status: 'coding',
    currentTask: 'Implementing TerminalPanel component',
    sessionDuration: '47m',
    permissions: ['Read', 'Write', 'Execute', 'Git'],
  },
  {
    id: 'claude-design',
    name: 'Claude Design',
    role: 'UI/UX design, visual specs, design tokens',
    color: '#8B5CF6',
    status: 'idle',
    lastOutput: 'Completed full dashboard design spec',
    sessionDuration: 'Inactive',
    permissions: ['Read', 'Design', 'Spec'],
  },
  {
    id: 'codex',
    name: 'Codex',
    role: 'Parallel background execution',
    color: '#06B6D4',
    status: 'not_connected',
    permissions: [],
  },
]

export const mockProject: Project = {
  id: 'zflow-brain-v1',
  name: 'zflow-brain-v1',
  progress: 67,
  phase: 'Implementation',
  totalTasks: 18,
  completedTasks: 12,
  status: 'active',
  lastActive: '2 min ago',
}

export const mockRecentProjects: Project[] = [
  { ...mockProject },
  {
    id: 'portfolio-site',
    name: 'portfolio-site',
    progress: 100,
    phase: 'Complete',
    totalTasks: 8,
    completedTasks: 8,
    status: 'completed',
    lastActive: '2 days ago',
  },
  {
    id: 'saas-api',
    name: 'saas-api',
    progress: 34,
    phase: 'Planning',
    totalTasks: 22,
    completedTasks: 7,
    status: 'paused',
    lastActive: '5 days ago',
  },
]

export const mockFeatures: Feature[] = [
  { id: '1', name: 'Dashboard shell + navigation', status: 'done' },
  { id: '2', name: 'Agent orchestration layer', status: 'in_progress' },
  { id: '3', name: 'Terminal integration', status: 'planned' },
  { id: '4', name: 'Review & approval flow', status: 'planned' },
  { id: '5', name: 'MCP tool management', status: 'planned' },
  { id: '6', name: 'Memory system', status: 'planned' },
]

export const mockMilestones: Milestone[] = [
  { id: '1', name: 'M1: Core shell + navigation', status: 'done', date: 'Apr 28' },
  { id: '2', name: 'M2: Agent integration', status: 'current', date: 'May 5' },
  { id: '3', name: 'M3: Terminal + Review', status: 'next', date: 'May 12' },
  { id: '4', name: 'M4: MCP + Memory + Polish', status: 'planned', date: 'May 19' },
]

export const mockReview: ReviewItem = {
  id: 'rev-1',
  agent: 'Claude Code',
  task: 'Implement TerminalPanel with xterm.js',
  files: [
    { path: 'src/components/viewers/TerminalPanel.tsx', status: 'added', additions: 112, deletions: 0 },
    { path: 'src/components/viewers/TerminalPanel.test.tsx', status: 'added', additions: 45, deletions: 0 },
    { path: 'src/pages/terminal.tsx', status: 'modified', additions: 18, deletions: 8 },
    { path: 'src/types/terminal.ts', status: 'modified', additions: 12, deletions: 4 },
  ],
  testsPassed: 38,
  testsFailed: 1,
  risk: 'medium',
  submittedAt: '3 minutes ago',
  notes: 'Implemented TerminalPanel using xterm.js with fit addon. The DiffViewer test failure is pre-existing and unrelated to this change.',
}

export const mockMCPTools: MCPTool[] = [
  {
    id: 'supabase',
    name: 'Supabase',
    description: 'Database, Auth, Storage',
    status: 'connected',
    permissions: [
      { name: 'DB Read', granted: true },
      { name: 'DB Write', granted: true },
      { name: 'Auth', granted: true },
      { name: 'Storage', granted: false },
    ],
    credentialStatus: 'valid',
    lastUsed: '12 min ago',
    lastUsedBy: 'Claude Code',
    requiredByProject: true,
  },
  {
    id: 'figma',
    name: 'Figma',
    description: 'Design files, assets',
    status: 'connected',
    permissions: [
      { name: 'Read Designs', granted: true },
      { name: 'Export Assets', granted: true },
    ],
    credentialStatus: 'valid',
    lastUsed: '1h ago',
    lastUsedBy: 'Claude Design',
    requiredByProject: true,
  },
  {
    id: 'stripe',
    name: 'Stripe',
    description: 'Payment processing',
    status: 'not_installed',
    permissions: [
      { name: 'Read', granted: false },
      { name: 'Write', granted: false },
    ],
    credentialStatus: 'missing',
    requiredByProject: true,
  },
  {
    id: 'resend',
    name: 'Resend',
    description: 'Email delivery',
    status: 'not_installed',
    permissions: [
      { name: 'Send', granted: false },
    ],
    credentialStatus: 'missing',
    requiredByProject: true,
  },
  {
    id: 'github',
    name: 'GitHub',
    description: 'Repository, Issues, PRs',
    status: 'connected',
    permissions: [
      { name: 'Repo Read', granted: true },
      { name: 'Repo Write', granted: true },
      { name: 'Issues', granted: true },
    ],
    credentialStatus: 'valid',
    lastUsed: '5 min ago',
    lastUsedBy: 'Claude Code',
    requiredByProject: false,
  },
]

export const mockMemory: MemoryItem[] = [
  {
    id: '1',
    category: 'decision',
    content: 'Use shadcn/ui for all UI components. No custom component library. Consistency over novelty.',
    source: 'ChatGPT Brain',
    project: 'zflow-brain',
    createdAt: '2 hours ago',
    pinned: true,
  },
  {
    id: '2',
    category: 'preference',
    content: 'User prefers functional components with hooks. Never use class components. Prefer named exports.',
    source: 'User (explicit)',
    createdAt: '1 day ago',
    pinned: false,
  },
  {
    id: '3',
    category: 'error',
    content: 'Tailwind arbitrary values like w-[calc(100%-20px)] fail this project\'s PostCSS config. Use utility classes only.',
    source: 'Claude Code (learned)',
    project: 'zflow-brain',
    createdAt: '3 days ago',
    pinned: false,
  },
  {
    id: '4',
    category: 'rule',
    content: 'All API responses must be typed with zod schemas. No raw JSON parsing.',
    source: 'User (explicit)',
    createdAt: '5 days ago',
    pinned: false,
  },
  {
    id: '5',
    category: 'stack',
    content: 'Default stack: React 18, TypeScript, Tailwind, Vite, Zustand. No Redux, no CSS-in-JS.',
    source: 'User (explicit)',
    createdAt: '1 week ago',
    pinned: true,
  },
  {
    id: '6',
    category: 'prompt',
    content: 'When generating components, always include: TypeScript interface, default export, JSDoc comment on the component.',
    source: 'ChatGPT Brain',
    project: 'zflow-brain',
    createdAt: '4 days ago',
    pinned: false,
  },
]

export const mockTerminalLines: TerminalLine[] = [
  { id: '1', content: '~/projects/zflow-brain', type: 'output' },
  { id: '2', content: '$ npm run dev', type: 'command' },
  { id: '3', content: '> zflow-brain@0.1.0 dev', type: 'output' },
  { id: '4', content: '> vite', type: 'output' },
  { id: '5', content: '', type: 'output' },
  { id: '6', content: '  VITE v5.3.1  ready in 890ms', type: 'success' },
  { id: '7', content: '', type: 'output' },
  { id: '8', content: '  > Local:   http://localhost:5173/', type: 'info' },
  { id: '9', content: '  > Network: http://192.168.1.10:5173/', type: 'info' },
  { id: '10', content: '', type: 'output' },
  { id: '11', content: '$ npx vitest run', type: 'command' },
  { id: '12', content: ' PASS  src/components/StatusBadge.test.tsx (3 tests)', type: 'success' },
  { id: '13', content: ' PASS  src/components/CommandInput.test.tsx (5 tests)', type: 'success' },
  { id: '14', content: ' PASS  src/components/AgentCard.test.tsx (4 tests)', type: 'success' },
  { id: '15', content: ' FAIL  src/components/DiffViewer.test.tsx (1 test)', type: 'error' },
  { id: '16', content: '   FAIL renders file diff correctly', type: 'error' },
  { id: '17', content: '     AssertionError: Expected 3 hunks, received 2', type: 'error' },
  { id: '18', content: '', type: 'output' },
  { id: '19', content: ' Test Files  1 failed | 11 passed (12)', type: 'output' },
  { id: '20', content: ' Tests       1 failed | 38 passed (39)', type: 'output' },
]
