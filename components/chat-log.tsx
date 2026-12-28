'use client'
import { createMemo, createEffect } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { lines } from '@/components/presentation'
import { Avatar } from './avatar'
import { MarkedText } from './marked-text'
export function ChatLog(props: { view: RoomView | null }) {
  const entries = createMemo(() => lines(props.view))
  let pinned = true
  const remember = () => {
    const node = document.getElementById('log')
    if (node) pinned = node.scrollHeight - node.scrollTop - node.clientHeight <= 2
  }
  createEffect(() => {
    entries()
    queueMicrotask(() => {
      const node = document.getElementById('log')
      if (node && pinned) node.scrollTop = node.scrollHeight
    })
  })
  return (
    <section
      id="log"
      className="log"
      role="log"
      aria-label="村の記録"
      aria-live="polite"
      tabindex={0}
      onScroll={remember}
    >
      {entries().map((entry) => (
        <article key={entry.key} className={'message ' + entry.channel}>
          {entry.speaker && <Avatar person={entry.speaker} />}
          <div>
            <small>{entry.label}</small>
            <div>
              <MarkedText text={entry.text} players={props.view?.players ?? []} />
            </div>
          </div>
        </article>
      ))}
    </section>
  )
}
