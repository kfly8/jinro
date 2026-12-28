'use client'
import { createMemo, createEffect } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { lines } from '@/components/presentation'
import { Avatar } from './avatar'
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
        <div key={entry.key}>
          {entry.divider && <h3 className="day-divider">{entry.divider}</h3>}
          <article className={'message ' + entry.channel}>
            {entry.speaker && <Avatar person={entry.speaker} />}
            <div>
              {entry.label && <small>{entry.label}</small>}
              <div>{entry.text}</div>
            </div>
          </article>
        </div>
      ))}
    </section>
  )
}
