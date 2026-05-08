import { Router } from 'express'
import { simpleGit, SimpleGit, StatusResult, DiffResult } from 'simple-git'
import { getActiveProject } from './project.js'

export const gitRouter = Router()

function getGit(): SimpleGit | null {
  const project = getActiveProject()
  if (!project) return null
  return simpleGit(project.path)
}

// Get git status
gitRouter.get('/status', async (_req, res) => {
  const git = getGit()
  if (!git) return res.status(400).json({ error: 'No active project' })

  try {
    const status = await git.status()
    res.json({
      branch: status.current,
      ahead: status.ahead,
      behind: status.behind,
      staged: status.staged,
      modified: status.modified,
      not_added: status.not_added,
      deleted: status.deleted,
      renamed: status.renamed,
      conflicted: status.conflicted,
      isClean: status.isClean(),
      tracking: status.tracking,
      files: status.files.map(f => ({
        path: f.path,
        index: f.index,
        working_dir: f.working_dir,
      })),
    })
  } catch (err: any) {
    if (err.message?.includes('not a git repository')) {
      return res.json({ isGitRepo: false, branch: null, files: [] })
    }
    res.status(500).json({ error: err.message })
  }
})

// Get diff (staged or unstaged)
gitRouter.get('/diff', async (req, res) => {
  const git = getGit()
  if (!git) return res.json({ diff: '' })

  try {
    const staged = req.query.staged === 'true'
    const filePath = req.query.file as string | undefined

    let diffText: string
    if (staged) {
      diffText = filePath
        ? await git.diff(['--cached', '--', filePath])
        : await git.diff(['--cached'])
    } else {
      diffText = filePath
        ? await git.diff(['--', filePath])
        : await git.diff()
    }

    res.json({ diff: diffText })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

// Get diff summary (additions/deletions per file)
gitRouter.get('/diff-summary', async (_req, res) => {
  const git = getGit()
  if (!git) return res.json({ changed: 0, insertions: 0, deletions: 0, files: [] })

  try {
    const summary = await git.diffSummary()
    res.json({
      changed: summary.changed,
      insertions: summary.insertions,
      deletions: summary.deletions,
      files: summary.files.map(f => ({
        file: f.file,
        changes: f.binary ? 0 : (f as any).changes,
        insertions: f.binary ? 0 : (f as any).insertions,
        deletions: f.binary ? 0 : (f as any).deletions,
        binary: f.binary,
      })),
    })
  } catch (err: any) {
    res.status(500).json({ error: err.message })
  }
})

// Get recent log
gitRouter.get('/log', async (req, res) => {
  const git = getGit()
  if (!git) return res.json({ total: 0, commits: [] })

  try {
    const count = parseInt(req.query.count as string) || 20
    const log = await git.log({ maxCount: count })
    res.json({
      total: log.total,
      commits: log.all.map(c => ({
        hash: c.hash,
        hashShort: c.hash.substring(0, 7),
        message: c.message,
        author: c.author_name,
        email: c.author_email,
        date: c.date,
      })),
    })
  } catch (err: any) {
    if (err.message?.includes('not a git repository') || err.message?.includes('not a git repo')) {
      return res.json({ total: 0, commits: [] })
    }
    res.status(500).json({ error: err.message })
  }
})

// Get changed files (combines staged + unstaged)
gitRouter.get('/changed-files', async (_req, res) => {
  const git = getGit()
  if (!git) return res.json([])

  try {
    const status = await git.status()
    const files: any[] = []

    for (const f of status.files) {
      let fileStatus: 'added' | 'modified' | 'deleted' = 'modified'
      if (f.index === '?' || f.index === 'A') fileStatus = 'added'
      else if (f.index === 'D' || f.working_dir === 'D') fileStatus = 'deleted'
      else if (f.index === 'M' || f.working_dir === 'M') fileStatus = 'modified'

      files.push({
        path: f.path,
        status: fileStatus,
        staged: f.index !== '?' && f.index !== ' ',
      })
    }

    // Get diff stats for insertion/deletion counts
    let diffSummary
    try {
      diffSummary = await git.diffSummary()
    } catch {
      diffSummary = { files: [] }
    }

    // Merge diff stats into file list
    for (const file of files) {
      const stat = diffSummary.files.find((s: any) => s.file === file.path) as any
      if (stat) {
        file.additions = stat.insertions ?? 0
        file.deletions = stat.deletions ?? 0
      } else {
        file.additions = 0
        file.deletions = 0
      }
    }

    res.json(files)
  } catch (err: any) {
    if (err.message?.includes('not a git repository') || err.message?.includes('not a git repo')) {
      return res.json([])
    }
    res.status(500).json({ error: err.message })
  }
})

// Get branches
gitRouter.get('/branches', async (_req, res) => {
  const git = getGit()
  if (!git) return res.json({ current: null, branches: [] })

  try {
    const branches = await git.branchLocal()
    res.json({
      current: branches.current,
      branches: branches.all,
    })
  } catch (err: any) {
    if (err.message?.includes('not a git repository') || err.message?.includes('not a git repo')) {
      return res.json({ current: null, branches: [] })
    }
    res.status(500).json({ error: err.message })
  }
})
