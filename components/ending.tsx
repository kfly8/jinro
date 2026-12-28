'use client'
import { createMemo } from '@barefootjs/client'
import type { Controls } from '@/components/presentation'
import { nightStory } from '@/components/presentation'
import { MarkedText } from './marked-text'
export function Ending(props: Controls) {
  const nights = createMemo(() => nightStory(props.view))
  return (
    <section className="ending paper" hidden={!props.view?.result}>
      <h2>夜の物語</h2>
      {nights().map((line) => (
        <p key={line.id}>
          <MarkedText text={line.text} players={props.view?.players ?? []} />
        </p>
      ))}
      {props.view?.you.isHost && (
        <button className="primary" onClick={() => props.send({ type: 'rematch' })}>
          もう一度遊ぶ
        </button>
      )}
    </section>
  )
}
