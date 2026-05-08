const apiKey = process.env.UPTIMEROBOT_API_KEY
const publicUrl = (process.env.ZFLOW_PUBLIC_URL || process.argv[2] || '').replace(/\/+$/, '')
const interval = String(process.env.UPTIMEROBOT_INTERVAL_SECONDS || '300')
const friendlyName = process.env.UPTIMEROBOT_FRIENDLY_NAME || 'ZFLOW Brain Render health'

function fail(message) {
  console.error(message)
  process.exit(1)
}

if (!apiKey) fail('Missing UPTIMEROBOT_API_KEY.')
if (!publicUrl || !/^https?:\/\//i.test(publicUrl)) {
  fail('Usage: UPTIMEROBOT_API_KEY=... node scripts/create-uptimerobot-monitor.mjs https://your-service.onrender.com')
}

const healthUrl = `${publicUrl}/healthz`

async function uptimeRobot(method, fields = {}) {
  const body = new URLSearchParams({
    api_key: apiKey,
    format: 'json',
    ...fields,
  })

  const res = await fetch(`https://api.uptimerobot.com/v2/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.stat !== 'ok') {
    const error = data.error?.message || data.error?.type || JSON.stringify(data)
    throw new Error(`${method} failed: ${error}`)
  }
  return data
}

function sameUrl(a, b) {
  return String(a || '').replace(/\/+$/, '') === String(b || '').replace(/\/+$/, '')
}

const list = await uptimeRobot('getMonitors', {
  search: healthUrl,
  logs: '0',
})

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

  console.log(JSON.stringify({
    ok: true,
    reused: true,
    monitor: { id: monitor.id, friendly_name: friendlyName },
    url: healthUrl,
    intervalSeconds: Number(interval),
  }, null, 2))
  process.exit(0)
}

const created = await uptimeRobot('newMonitor', {
  type: '1',
  friendly_name: friendlyName,
  url: healthUrl,
  interval,
})

console.log(JSON.stringify({
  ok: true,
  reused: false,
  monitor: created.monitor,
  url: healthUrl,
  intervalSeconds: Number(interval),
}, null, 2))
