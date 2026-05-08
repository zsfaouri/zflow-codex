import { build } from 'esbuild'
import { mkdirSync } from 'fs'

mkdirSync('dist-server', { recursive: true })

await build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist-server/index.cjs',
  external: ['node-pty'],
  sourcemap: false,
  // Polyfill import.meta.url for CJS bundles
  banner: {
    js: 'const __importMetaUrl = require("url").pathToFileURL(__filename).href;',
  },
  define: {
    'import.meta.url': '__importMetaUrl',
  },
})

console.log('Server bundled to dist-server/index.cjs')
