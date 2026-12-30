'use client'
import { createMemo, createEffect } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { focused, lines } from '@/components/presentation'
import { Avatar } from './avatar'
export function ChatLog(props: { view: RoomView | null }) {
  const entries = createMemo(() => {
    const v = props.view
    if (!v) return []
    const task = focused(v)
    const announcement = v.phase === 'morning' || v.phase === 'verdict'
    // Somebody taken along in the morning does not belong to the verdict of the same day.
    const since = v.phase === 'verdict' ? (v.log.findLast((e) => e.kind === 'vote')?.id ?? 0) : 0
    const log = v.log.filter((e) => {
      if (task) return e.channel === 'wolves' && v.chat.includes('wolves')
      // The living read their results on their own card.
      if (e.channel === 'private' && v.you.alive && v.phase !== 'ended') return false
      if (e.channel === 'ghosts') return true
      if (announcement)
        return (
          e.day === v.day &&
          e.id > since &&
          e.kind === 'system' &&
          (e.phase === 'hunter' || (v.phase === 'verdict' && e.phase === 'verdict'))
        )
      return e.channel !== 'wolves' || !v.you.alive || v.phase === 'ended'
    })
    return lines({ ...v, log })
  })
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
      hidden={!entries().length && props.view?.phase !== 'day'}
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
              <div>
                {entry.quote && <blockquote>{entry.quote}</blockquote>}
                {entry.text}
              </div>
            </div>
          </article>
        </div>
      ))}
    </section>
  )
}
