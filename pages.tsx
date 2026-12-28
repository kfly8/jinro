import { woodcuts } from './components/woodcuts'
import { Toolbar } from '@/components/toolbar'
import { Guide } from '@/components/guide'
import { EntryForm } from '@/components/entry-form'
import type { Hono } from 'hono'
import { raw } from 'hono/html'
import { renderer } from './renderer'
import { Village } from '@/components/village'
import { landscape, logo } from './components/landscape'

export function registerPages(app: Hono) {
  app.on(
    'GET',
    ['/', '/r', '/preview'],
    async (c, next) => {
      const url = new URL(c.req.url)
      if (c.req.path === '/preview' && !['localhost', '127.0.0.1'].includes(url.hostname)) return c.notFound()
      return renderer(c, next)
    },
    (c) =>
      c.render(
        <div id="book" className={c.req.path === '/' ? 'home' : 'game'}>
          <div className="scene" aria-hidden="true">
            {raw(landscape)}
          </div>
          <a className="brand" href="/" aria-label="人狼 霧と鐘の村 ホーム">
            {raw(logo)}
          </a>
          {raw(woodcuts)}
          <Guide />
          {c.req.path === '/' ? (
            <div className="shell">
              <Toolbar />
            </div>
          ) : (
            <Village preview={c.req.path === '/preview'} />
          )}
          {c.req.path === '/' && (
            <main className="cover">
              <EntryForm />
            </main>
          )}
        </div>,
      ),
  )
}
