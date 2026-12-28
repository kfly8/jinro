'use client'
import { createMemo, createEffect, createSignal, onCleanup } from '@barefootjs/client'
import { instruction, annotated, focused, stage, type Controls } from '@/components/presentation'
import { openDialog } from '@/components/dialogs'

export function Instruction(props: Controls) {
  const [hurry, setHurry] = createSignal(false)
  createEffect(() => {
    const v = props.view
    const delay = v?.you.isHost && v.endsAt ? v.endsAt - v.now - 10000 : 0
    setHurry(delay > 0)
    if (delay <= 0) return
    const timer = window.setTimeout(() => setHurry(false), delay)
    onCleanup(() => window.clearTimeout(timer))
  })
  const text = createMemo(() => {
    const v = props.view
    if (!v) return []
    return annotated(focused(v) && stage(v) !== 'role' ? '' : instruction(v))
  })
  return (
    <section className="intro">
      <strong aria-live="polite" hidden={!text().length}>
        {text().map((part) => (
          <span key={part.index}>
            {part.kana ? (
              <ruby>
                {part.word}
                <rt>{part.kana}</rt>
              </ruby>
            ) : (
              part.word
            )}
          </span>
        ))}
      </strong>
      {props.view?.waiting != null && (props.view.phase !== 'day' || !props.view.you.alive) && (
        <b>あと{props.view?.waiting}人</b>
      )}
      {props.view?.ai === 'resting' && <small>AIはお休み中</small>}
      {props.view?.you.role &&
        props.view.phase !== 'ended' &&
        !props.view.prompts.some((p) => p.type === 'confirmRole') && (
          <button onClick={() => openDialog('secret')}>自分の役</button>
        )}
      {hurry() && (
        <button onClick={() => props.view && props.send({ type: 'hurry', phase: props.view.phase })}>
          あと10秒にする
        </button>
      )}
    </section>
  )
}
