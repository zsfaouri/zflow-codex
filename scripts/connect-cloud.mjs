import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'

const RENDER_API = 'https://api.render.com/v1'
const UPTIMEROBOT_API = 'https://api.uptimerobot.com/v2'
const args = process.argv.slice(2)
const flags = new Set(args.filter(arg => arg.startsWith('--')))
const positional = args.filter(arg => !arg.startsWith('--'))
const dryRun = flags.has('--dry-run')
const noRender = flags.has('--no-render')
const noUptimeRobot = flags.has('--no-uptimerobot')
const noDeploy = flags.has('--no-deploy')

const serviceName = process.env.RENDER_SERVICE_NAME || 'zflow-brain'
const renderApiKey = process.env.RENDER_API_KEY || ''
const uptimeRobotApiKey = process.env.UPTIMEROBOT_API_KEY || ''
const publicUrlInput = (process.env.ZFLOW_PUBLIC_URL || positional[0] || '').replace(/\/+$/, '')
const interval = String(process.env.UPTIMEROBOT_INTERVAL_SECONDS || '300')
const friendlyName = process.env.UPTIMEROBOT_FRIENDLY_NAME || 'ZFLOW Brain Render health'

const requiredServiceEnv = [
  ['NODE_ENV', 'production'],
  ['PORT', '10000'],
  ['ZFLOW_HOME', '/data/.zflow-brain'],
  ['ZFLOW_WORKSPACE_ROOT', '/data/workspace'],
  ['ZFLOW_DIST_PATH', '/app/dist'],
  ['ZFLOW_BUILDER_TIMEOUT_MS', '900000'],
]

function fail(message) {
  console.error(message)
  process.exit(1)
}

function info(message) {
  console.log(message)
}

function json(data) {
  console.log(JSON.stringify(data, null, 2))
}

function firstEnv(...names) {
  for (const name of names) {
    const value = process.env[name]
    if (value) return value
  }
  return ''
}

function currentBranch() {
  try {
    return execFileSync('git', ['branch', '--show-current'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function remoteRepo() {
  try {
    const value = execFileSync('git', ['remote', 'get-url', 'origin'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (!value) return ''
    if (value.startsWith('git@github.com:')) return `https://github.com/${value.slice('git@github.com:'.length).replace(/\.git$/, '')}`
    return value.replace(/\.git$/, '')
  } catch {
    return ''
  }
}

async function renderFetch(endpoint, options = {}) {
  const res = await fetch(`${RENDER_API}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${renderApiKey}`,
      Accept: 'application/json',
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) {
    const message = data?.message || data?.error || text || res.statusText
    throw new Error(`Render ${endpoint} failed (${res.status}): ${message}`)
  }
  return data
}

async function uptimeRobot(method, fields = {}) {
  const body = new URLSearchParams({
    api_key: uptimeRobotApiKey,
    format: 'json',
    ...fields,
  })
  const res = await fetch(`${UPTIMEROBOT_API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.stat !== 'ok') {
    const message = data.error?.message || data.error?.type || JSON.stringify(data)
    throw new Error(`UptimeRobot ${method} failed: ${message}`)
  }
  return data
}

async function resolveOwnerId() {
  if (process.env.RENDER_OWNER_ID) return process.env.RENDER_OWNER_ID
  const owners = await renderFetch('/owners?limit=100')
  const rows = owners.map(row => row.owner).filter(Boolean)
  if (rows.length === 1) return rows[0].id
  if (rows.length === 0) throw new Error('No Render workspaces returned for this API key.')
  throw new Error(`Multiple Render workspaces found. Set RENDER_OWNER_ID to one of: ${rows.map(row => `${row.name}:${row.id}`).join(', ')}`)
}

async function validateBlueprint(ownerId) {
  const blueprintPath = path.resolve('render.yaml')
  if (!fs.existsSync(blueprintPath)) throw new Error('render.yaml not found.')
  const form = new FormData()
  form.append('ownerId', ownerId)
  form.append('file', new Blob([fs.readFileSync(blueprintPath)], { type: 'application/x-yaml' }), 'render.yaml')
  return renderFetch('/blueprints/validate', { method: 'POST', body: form })
}

async function findService(ownerId) {
  if (process.env.RENDER_SERVICE_ID) {
    return renderFetch(`/services/${encodeURIComponent(process.env.RENDER_SERVICE_ID)}`)
  }
  const qs = new URLSearchParams({
    ownerId,
    name: serviceName,
    type: 'web_service',
    limit: '20',
  })
  const rows = await renderFetch(`/services?${qs}`)
  return rows.map(row => row.service).find(service => service.name === serviceName) || null
}

function serviceUrl(service) {
  return String(service?.serviceDetails?.url || '').replace(/\/+$/, '')
}

function renderEnvVars() {
  const accessToken = firstEnv('RENDER_ZFLOW_ACCESS_TOKEN', 'ZFLOW_ACCESS_TOKEN')
  const openAiKey = firstEnv('RENDER_OPENAI_API_KEY', 'OPENAI_API_KEY', 'ZFLOW_OPENAI_API_KEY')
  const anthropicKey = firstEnv('RENDER_ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ZFLOW_ANTHROPIC_API_KEY')
  const envVars = requiredServiceEnv.map(([key, value]) => ({ key, value }))

  if (!accessToken) throw new Error('Missing ZFLOW_ACCESS_TOKEN or RENDER_ZFLOW_ACCESS_TOKEN.')
  if (!openAiKey) throw new Error('Missing OPENAI_API_KEY or RENDER_OPENAI_API_KEY.')

  envVars.push({ key: 'ZFLOW_ACCESS_TOKEN', value: accessToken })
  envVars.push({ key: 'OPENAI_API_KEY', value: openAiKey })
  if (anthropicKey) envVars.push({ key: 'ANTHROPIC_API_KEY', value: anthropicKey })
  return envVars
}

async function createRenderService(ownerId) {
  const repo = process.env.RENDER_REPO || remoteRepo()
  if (!repo) throw new Error('Render service does not exist and no Git repo is available. Set RENDER_REPO to the GitHub repo URL.')

  const branch = process.env.RENDER_BRANCH || currentBranch() || 'main'
  const body = {
    type: 'web_service',
    name: serviceName,
    ownerId,
    repo,
    branch,
    autoDeploy: 'yes',
    envVars: renderEnvVars(),
    serviceDetails: {
      runtime: 'docker',
      plan: process.env.RENDER_PLAN || 'starter',
      region: process.env.RENDER_REGION || 'oregon',
      healthCheckPath: '/healthz',
      disk: {
        name: 'zflow-data',
        mountPath: '/data',
        sizeGB: Number(process.env.RENDER_DISK_SIZE_GB || '1'),
      },
      envSpecificDetails: {
        dockerfilePath: './Dockerfile.cloud',
        dockerContext: '.',
      },
    },
  }

  const created = await renderFetch('/services', { method: 'POST', body: JSON.stringify(body) })
  return {
    service: created.service || created,
    deployId: created.deployId || null,
  }
}

async function triggerDeploy(serviceId) {
  return renderFetch(`/services/${encodeURIComponent(serviceId)}/deploys`, {
    method: 'POST',
    body: JSON.stringify({ clearCache: 'do_not_clear' }),
  })
}

function sameUrl(a, b) {
  return String(a || '').replace(/\/+$/, '') === String(b || '').replace(/\/+$/, '')
}

async function ensureUptimeRobot(publicUrl) {
  if (!publicUrl || !/^https?:\/\//i.test(publicUrl)) throw new Error('Missing public Render URL for UptimeRobot.')
  const healthUrl = `${publicUrl.replace(/\/+$/, '')}/healthz`
  const list = await uptimeRobot('getMonitors', { search: healthUrl, logs: '0' })
  const monitor = (list.monitors || []).find(item => sameUrl(item.url, healthUrl))

  if (monitor) {
    const shouldEdit = String(monitor.friendly_name || '') !== friendlyName
      || String(monitor.interval || monitor.monitor_interval || '') !== interval
    if (shouldEdit) {
      await uptimeRobot('editMonitor', {
        id: String(monitor.id),
        friendly_name: friendlyName,
        url: healthUrl,
        interval,
        status: '1',
      })
    }
    return { reused: true, monitor: { id: monitor.id, friendly_name: friendlyName }, url: healthUrl }
  }

  const created = await uptimeRobot('newMonitor', {
    type: '1',
    friendly_name: friendlyName,
    url: healthUrl,
    interval,
  })
  return { reused: false, monitor: created.monitor, url: healthUrl }
}

function dryRunReport() {
  const missing = []
  if (!noRender && !renderApiKey) missing.push('RENDER_API_KEY')
  if (!noUptimeRobot && !uptimeRobotApiKey) missing.push('UPTIMEROBOT_API_KEY')
  if (!noRender && !process.env.RENDER_SERVICE_ID && !process.env.RENDER_REPO && !remoteRepo()) missing.push('RENDER_REPO or existing Render service')
  if (!noRender && !firstEnv('RENDER_ZFLOW_ACCESS_TOKEN', 'ZFLOW_ACCESS_TOKEN')) missing.push('ZFLOW_ACCESS_TOKEN')
  if (!noRender && !firstEnv('RENDER_OPENAI_API_KEY', 'OPENAI_API_KEY', 'ZFLOW_OPENAI_API_KEY')) missing.push('OPENAI_API_KEY')

  json({
    ok: missing.length === 0,
    dryRun: true,
    missing,
    render: noRender ? 'disabled' : {
      serviceName,
      ownerId: process.env.RENDER_OWNER_ID || 'auto',
      serviceId: process.env.RENDER_SERVICE_ID || 'auto',
      repo: process.env.RENDER_REPO || remoteRepo() || null,
      branch: process.env.RENDER_BRANCH || currentBranch() || 'main',
    },
    uptimeRobot: noUptimeRobot ? 'disabled' : {
      publicUrl: publicUrlInput || 'from Render service URL',
      intervalSeconds: Number(interval),
      friendlyName,
    },
  })
}

if (dryRun) {
  dryRunReport()
  process.exit(0)
}

if (!noRender && !renderApiKey) fail('Missing RENDER_API_KEY.')
if (!noUptimeRobot && !uptimeRobotApiKey) fail('Missing UPTIMEROBOT_API_KEY.')

let service = null
let deploy = null
let renderBlueprint = null
let publicUrl = publicUrlInput

try {
  if (!noRender) {
    const ownerId = await resolveOwnerId()
    renderBlueprint = await validateBlueprint(ownerId)
    if (!renderBlueprint.valid) {
      fail(`Render blueprint invalid: ${JSON.stringify(renderBlueprint.errors || [], null, 2)}`)
    }

    service = await findService(ownerId)
    if (!service) {
      info(`Creating Render web service: ${serviceName}`)
      const created = await createRenderService(ownerId)
      service = created.service
      if (created.deployId) deploy = { id: created.deployId, status: 'created' }
    } else {
      info(`Reusing Render web service: ${service.name} (${service.id})`)
    }

    publicUrl = publicUrl || serviceUrl(service)
    if (!noDeploy && !deploy) deploy = await triggerDeploy(service.id)
  }

  let uptimeRobot = null
  if (!noUptimeRobot) {
    uptimeRobot = await ensureUptimeRobot(publicUrl)
  }

  json({
    ok: true,
    render: service ? {
      serviceId: service.id,
      serviceName: service.name,
      dashboardUrl: service.dashboardUrl,
      publicUrl,
      blueprint: renderBlueprint?.plan || null,
      deploy: deploy ? { id: deploy.id, status: deploy.status } : null,
    } : null,
    uptimeRobot: uptimeRobot ? {
      reused: uptimeRobot.reused,
      monitor: uptimeRobot.monitor,
      url: uptimeRobot.url,
      intervalSeconds: Number(interval),
    } : null,
  })
} catch (error) {
  fail(error.message)
}
