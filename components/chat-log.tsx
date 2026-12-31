'use client'
import { createMemo, createEffect, createSignal, onCleanup, onMount, untrack } from '@barefootjs/client'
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
  const [back, setBack] = createSignal(false)
  const yesterday = createMemo(() => {
    const v = props.view
    return v?.phase === 'day' && v.log.some((e) => e.from && e.day > 0 && e.day === v.day - 1) ? v.day - 1 : 0
  })
  let height = 0
  const remember = () => {
    const node = document.getElementById('log')
    // A log that has just changed its size was not scrolled by the reader.
    if (node?.clientHeight === height) setBack(node.scrollHeight - node.scrollTop - node.clientHeight > 2)
  }
  const jump = () => {
    const node = document.getElementById('log')
    if (!node) return
    const start = [...node.querySelectorAll('.day-divider')].find(
      (x) => x.textContent === yesterday() + '日目',
    )
    if (back() || !start) node.scrollTop = node.scrollHeight
    else node.scrollTop += start.getBoundingClientRect().top - node.getBoundingClientRect().top
    remember()
  }
  // The keyboard takes room from the log, and the newest line must stay in sight.
  onMount(() => {
    const node = document.getElementById('log')
    if (!node) return
    const resized = new ResizeObserver(() => {
      height = node.clientHeight
      if (!untrack(back)) node.scrollTop = node.scrollHeight
      remember()
    })
    resized.observe(node)
    onCleanup(() => resized.disconnect())
  })
  let scene = ''
  createEffect(() => {
    entries()
    // Each phase opens at the newest line, wherever the reader was before.
    const now = props.view?.phase + ':' + props.view?.day
    const opened = scene !== now
    scene = now
    queueMicrotask(() => {
      const node = document.getElementById('log')
      if (!node || (untrack(back) && !opened)) return
      node.scrollTop = node.scrollHeight
      setBack(false)
    })
  })
  return (
    <div className="talk">
      <button className="look-back" hidden={!yesterday()} onClick={jump}>
        {back() ? '↓ いまの話' : '↑ ' + yesterday() + '日目の話'}
      </button>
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
    </div>
  )
}
