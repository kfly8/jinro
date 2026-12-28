import { EntryForm } from '@/components/entry-form'
import type { Hono } from 'hono'
import { raw } from 'hono/html'
import { renderer } from './renderer'
import { Village } from '@/components/village'
import { landscape, logo } from './client/landscape'

export function registerPages(app: Hono) {
  app.on(
    'GET',
    ['/', '/r', '/preview'],
    async (c, next) => {
      const url = new URL(c.req.url)
      const socketOrigin = (url.protocol === 'https:' ? 'wss://' : 'ws://') + url.host
      if (c.req.path === '/preview' && !['localhost', '127.0.0.1'].includes(url.hostname)) return c.notFound()
      c.header('X-Robots-Tag', 'noindex')
      c.header(
        'Content-Security-Policy',
        `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' ${socketOrigin}; base-uri 'none'; object-src 'none'; frame-ancestors 'none'`,
      )
      return renderer(c, next)
    },
    (c) =>
      c.render(
        <div id="book" className={c.req.path === '/' ? 'home' : 'game'}>
          <div className="scene" aria-hidden="true">
            {raw(landscape)}
          </div>
          <a className="brand" href="/" aria-label="人狼 わが家の村 ホーム">
            {raw(logo)}
          </a>
          <Village home={c.req.path === '/'} preview={c.req.path === '/preview'} />
          {c.req.path === '/' && (
            <main className="cover">
              <EntryForm />
            </main>
          )}
        </div>,
      ),
  )
}
