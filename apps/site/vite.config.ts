import { defineConfig, type Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { residentDashboard } from './dev-dashboard'

// The public website at swaswaste.com: plain HTML pages, one small script each.
// <!-- include:NAME --> pulls in partials/NAME.html (header, header-light, header-float, footer, icons, register-banner).
const here = (p: string) => resolve(__dirname, p)
const PAGES = ['index.html', 'about/index.html', 'how-it-works/index.html', 'contact/index.html', 'privacy/index.html', '404.html']

function partials(): Plugin {
  const read = (name: string) => {
    const file = name === 'header-light' || name === 'header-float' ? 'header' : name
    let html = readFileSync(here(`partials/${file}.html`), 'utf8').replace(/^<!--[\s\S]*?-->\s*/, '')
    if (file === 'header') {
      // Every page gets the fixed floating bar (it picks white or dark text from what is behind it).
      // header-float (home) has no spacer: its hero is built to sit under the bar. The others keep
      // the room the old in-page bar took, so their first lines do not slide under it.
      html = html.replace('NAVCLASS', 'topnav float')
      if (name !== 'header-float') html = html.replace('</nav>', '</nav><div class="nav-space" aria-hidden="true"></div>')
    }
    return html
  }
  return {
    name: 'swas-partials',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        html = html.replace(/<!-- include:([a-z-]+) -->/g, (_, name: string) => read(name))
        // Mark the current page's links from <body data-page="…">
        const page = /<body[^>]*\bdata-page="([a-z]+)"/.exec(html)?.[1]
        if (page) html = html.replaceAll(`data-page-link="${page}"`, `data-page-link="${page}" aria-current="page"`)
        return {
          html,
          // Sections only hide for the scroll reveal when scripts can run
          tags: [{ tag: 'script', children: "document.documentElement.classList.add('js')", injectTo: 'head-prepend' }],
        }
      },
    },
  }
}

export default defineConfig({
  // residentDashboard: on this PC, Resident login / Register open the residents' dashboard like on the live site
  plugins: [partials(), residentDashboard()],
  build: {
    rollupOptions: { input: Object.fromEntries(PAGES.filter((p) => existsSync(here(p))).map((p) => [p.replace(/\/?index\.html$|\.html$/, '') || 'home', here(p)])) },
  },
  server: {
    port: 5176,
    host: true,
    // The SWAS API (apps/api) on port 3001 answers /res/stats and /res/contact
    proxy: { '/res/': { target: 'http://127.0.0.1:3001', changeOrigin: false } },
  },
})
