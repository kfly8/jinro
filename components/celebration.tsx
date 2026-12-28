'use client'
import type { RoomView } from '../shared/protocol'
export function Celebration(props: { view: RoomView | null }) {
  return (
    <section className="celebration" aria-live="polite" hidden={!props.view?.result}>
      <svg viewBox="0 0 900 250" aria-hidden="true">
        <use href={'#win-' + props.view?.result?.winner} />
      </svg>
      <h2>{props.view?.result?.text}</h2>
    </section>
  )
}
