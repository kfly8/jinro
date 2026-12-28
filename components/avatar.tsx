'use client'
import type { PlayerView } from '../shared/protocol'
export function Avatar(props: { person: PlayerView }) {
  return (
    <span className="identity">
      <svg aria-hidden="true" viewBox="0 0 100 100">
        <use href={props.person.alive ? '#face-' + props.person.avatar : '#ghost'} />
      </svg>
      <b>
        {props.person.name}
        {props.person.isNpc && <span className="badge">AI</span>}
      </b>
    </span>
  )
}
