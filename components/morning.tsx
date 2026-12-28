'use client'
import { createMemo } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { MarkedText } from './marked-text'
export function Morning(props: { view: RoomView | null }) {
  const news = createMemo(
    () =>
      props.view?.log.filter(
        (e) => e.phase === 'morning' && e.day === props.view?.day && e.channel === 'public' && !e.from,
      ) ?? [],
  )
  return (
    <section className="morning" hidden={props.view?.phase !== 'morning'} aria-live="polite">
      {news().map((line) => (
        <h2 key={line.id}>
          <MarkedText text={line.text} players={props.view?.players ?? []} />
        </h2>
      ))}
    </section>
  )
}
