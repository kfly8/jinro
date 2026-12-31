import { woodcuts } from './components/woodcuts'
import { Toolbar } from '@/components/toolbar'
import { Guide } from '@/components/guide'
import { EntryForm } from '@/components/entry-form'
import { raw } from 'hono/html'
import { Village } from '@/components/village'
import { landscape, logo } from './components/landscape'

export function pageBody(mode: 'home' | 'game' | 'preview') {
  return (
    <div id="book" className={mode === 'home' ? 'home' : 'game'}>
      <div className="sky-edge" aria-hidden="true" />
      <div className="scene" aria-hidden="true">
        {raw(landscape)}
      </div>
      <a className="brand" href="/" aria-label="人狼 霧と鐘の村 ホーム">
        {raw(logo)}
      </a>
      {raw(woodcuts)}
      <Guide />
      {mode === 'home' ? (
        <div className="shell">
          <Toolbar />
        </div>
      ) : (
        <Village preview={mode === 'preview'} />
      )}
      {mode === 'home' && (
        <main className="cover">
          <EntryForm />
        </main>
      )}
    </div>
  )
}
