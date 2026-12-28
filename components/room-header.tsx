'use client'
import { createSignal, createEffect, onCleanup, createMemo } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { remaining } from '../client/connection'
import { phases } from '@/components/fixtures'

export function RoomHeader(props: { view: RoomView | null }) {
  const [clock, setClock] = createSignal('')
  const heading = createMemo(() =>
    props.view ? (props.view.day ? props.view.day + '日目　' : '') + phases[props.view.phase] : '',
  )
  createEffect(() => {
    const v = props.view
    if (!v || !v.endsAt) {
      setClock('')
      return
    }
    const start = performance.now()
    const tick = () => setClock(remaining(v, performance.now() - start))
    tick()
    const interval = window.setInterval(tick, 500)
    onCleanup(() => window.clearInterval(interval))
  })
  return (
    <header>
      <h1 aria-live="polite">{heading()}</h1>
      <time aria-label="残り時間">{clock()}</time>
    </header>
  )
}
