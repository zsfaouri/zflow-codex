# ZFLOW Brain Always-On Mobile Deployment

A laptop app stops when the laptop is off. For phone access while the laptop is off, run ZFLOW Brain on Render and monitor `/healthz` with UptimeRobot.

## Render Blueprint

This repo includes `render.yaml`. Use Render Blueprints and point Render at this repository. The blueprint creates a Docker web service with:

- `healthCheckPath: /healthz`
- persistent storage mounted at `/data`
- config and memory stored under `/data/.zflow-brain`
- builder workspace stored under `/data/workspace`

Set these secrets in Render when prompted:

- `ZFLOW_ACCESS_TOKEN`
- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY` if Claude should run

## Render + UptimeRobot API Connection

The repo also includes an idempotent API connection command. It validates `render.yaml`, reuses or creates the Render web service, triggers a deploy, then creates or reuses an UptimeRobot monitor for `/healthz`.

Required environment:

```powershell
$env:RENDER_API_KEY="rnd_..."
$env:UPTIMEROBOT_API_KEY="ur..."
$env:ZFLOW_ACCESS_TOKEN="strong-mobile-access-token"
$env:OPENAI_API_KEY="sk-proj-..."
```

Required only when creating a new Render service instead of reusing an existing service named `zflow-brain`:

```powershell
$env:RENDER_REPO="https://github.com/owner/repo"
$env:RENDER_BRANCH="main"
```

Required when the Render API key has access to multiple workspaces:

```powershell
$env:RENDER_OWNER_ID="tea-..."
```

Optional:

```powershell
$env:ANTHROPIC_API_KEY="sk-ant-..."
$env:RENDER_SERVICE_ID="srv-..."
$env:RENDER_SERVICE_NAME="zflow-brain"
$env:UPTIMEROBOT_INTERVAL_SECONDS="300"
```

Dry run:

```powershell
npm run cloud:connect -- --dry-run
```

Connect Render and UptimeRobot:

```powershell
npm run cloud:connect
```

UptimeRobot only, after Render has a public URL:

```powershell
$env:UPTIMEROBOT_API_KEY="ur..."
npm run uptimerobot:create -- https://your-render-service.onrender.com
```

## Build

```powershell
docker build -f Dockerfile.cloud -t zflow-brain-cloud .
```

## Run

```powershell
docker run -d --name zflow-brain `
  -p 3001:3001 `
  -e ZFLOW_ACCESS_TOKEN="change-this-token" `
  -e OPENAI_API_KEY="sk-proj-..." `
  -e ANTHROPIC_API_KEY="sk-ant-..." `
  -e ZFLOW_PREVIEW_URL="https://your-domain.example" `
  -v zflow-brain-config:/root/.zflow-brain `
  -v zflow-workspace:/workspace `
  zflow-brain-cloud
```

## UptimeRobot

Create an HTTP(s) monitor against:

```text
https://your-render-service.onrender.com/healthz
```

Use a 5 minute interval for a free Render service. For API setup:

```powershell
$env:UPTIMEROBOT_API_KEY="your-main-api-key"
npm run uptimerobot:create -- https://your-render-service.onrender.com
```

## Mobile Install

Open the deployed Render URL on the phone, open Settings in ZFLOW, enter the same `ZFLOW_ACCESS_TOKEN`, then use the browser action menu to add it to the home screen.

## Notes

- `ZFLOW_ACCESS_TOKEN` protects `/api/*` and `/ws` when the app is exposed publicly.
- `/healthz` stays public so Render and UptimeRobot can monitor it.
- Free Render web services spin down after inactivity and have an ephemeral filesystem. The included blueprint uses a paid `starter` web service with a persistent disk because ZFLOW memory and generated projects must survive restarts.
- Codex and Claude CLIs are installed inside the image. Kimi still needs a real CLI command configured in Settings. Gemma needs an Ollama host/model path if you want local-model builds in the cloud.
