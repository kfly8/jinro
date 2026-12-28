'use client'

import { createSignal, onMount } from '@barefootjs/client'
import { boot, guide, reading } from '../client/main'

export function Village(props: { home: boolean; preview: boolean }) {
  const [ruby, setRuby] = createSignal(true)
  const [phase, setPhase] = createSignal('')
  onMount(() => {
    setRuby(reading())
    boot(props.home, props.preview, setPhase)
  })
  return (
    <div className="shell">
      <nav aria-label="おたすけ">
        <button aria-pressed={ruby()} onClick={() => setRuby(reading(!ruby()))}>
          ふりがな<span>{ruby() ? '入' : '切'}</span>
        </button>
        <button onClick={() => guide()}>遊び方</button>
      </nav>
      <div id="switches" />
      <header>
        <h1 aria-live="polite">{phase()}</h1>
        <time id="clock" />
      </header>
      <div id="status" role="status" />
      <div id="stage" role={props.home ? 'presentation' : 'main'} />
      <div id="error" role="alert" />
    </div>
  )
}
