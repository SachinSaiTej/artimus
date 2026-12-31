import { connect } from 'node:net'
import { defineConfig, type Connect, type Plugin } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The server for accounts (services/api). The app asks it on the same address, so its cookie just works.
const API_URL = new URL(process.env.ARTIMUS_API_URL ?? 'http://127.0.0.1:8000')
const proxy = { '/api': { target: API_URL.origin } }

const isRunning = (url: URL): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host: url.hostname, port: Number(url.port || 80), timeout: 500 })
    const done = (up: boolean) => () => {
      socket.destroy()
      resolve(up)
    }
    socket.once('connect', done(true)).once('error', done(false)).once('timeout', done(false))
  })

/** The server is optional. Without it there are no accounts, instead of an error in the terminal at every visit. */
function withoutAccounts(): Plugin {
  const answer: Connect.NextHandleFunction = (_req, res, next) => {
    void isRunning(API_URL).then((up) => {
      if (up) return next()
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ user: null, providers: [], unreachable: true }))
    })
  }
  return {
    name: 'artimus-without-accounts',
    configureServer: (server) => void server.middlewares.use('/api/session', answer),
    configurePreviewServer: (server) => void server.middlewares.use('/api/session', answer),
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), withoutAccounts()],
  // Without this, `localhost` may mean IPv6 only, and http://127.0.0.1:5173 does not open.
  server: { host: '127.0.0.1', proxy },
  preview: { proxy },
  build: {
    // The only chunk over 500 kB is ELK (auto-layout, ~1.45 MB / 445 kB gzip). It is
    // loaded on first Auto-layout click, never at startup. Initial JS stays < 400 kB.
    chunkSizeWarningLimit: 1500,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
