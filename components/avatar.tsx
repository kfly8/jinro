'use client'
import type { PlayerView } from '../shared/protocol'
export function Avatar({ person }: { person: PlayerView }) {
  return (
    <span className="identity">
      <svg aria-hidden="true" viewBox="0 0 100 100">
        <use href={person.alive ? '#face-' + person.avatar : '#ghost'} />
      </svg>
      <b>
        {person.name}
        {person.isNpc && <span className="badge">AI</span>}
      </b>
    </span>
  )
}
