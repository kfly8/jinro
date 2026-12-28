'use client'
import { createEffect, createMemo, createSignal } from '@barefootjs/client'
import { annotated, focused, hint, instruction, stage, verbs, type Controls } from '@/components/presentation'
import { Avatar } from './avatar'

export function Choices(props: Controls & { previewPick: boolean }) {
  const [pick, setPick] = createSignal('')
  const [editing, setEditing] = createSignal(false)
  const shown = createMemo(() => !!props.view && focused(props.view) && stage(props.view) !== 'role')
  const target = createMemo(() => props.view?.prompts.find((p) => p.type === 'target' || p.type === 'vote'))
  const sleep = createMemo(() => props.view?.prompts.some((p) => p.type === 'sleep'))
  // Keep a local draft through chat, timer and readiness updates, never across steps.
  const step = createMemo(() =>
    [props.view?.phase, props.view?.day, props.view?.you.role, target()?.chosen, props.previewPick].join('/'),
  )
  createEffect(() => {
    step()
    setEditing(false)
    setPick(props.previewPick ? '1' : '')
  })
  const done = createMemo(() => !editing() && (target() ? !!target()?.chosen : !sleep()))
  const name = (id?: string | null) => props.view?.players.find((p) => p.id === id)?.name
  const label = createMemo(() => {
    const action = target()
    if (!action || !action.candidates.includes(pick())) return 'ひとり選んでね'
    return name(pick()) + 'さん' + verbs[action.type === 'vote' ? 'vote' : action.ability]
  })
  const title = createMemo(() => annotated(shown() && props.view ? instruction(props.view) : ''))
  const faces = createMemo(
    () =>
      props.view?.players.filter((p) =>
        props.view?.phase === 'night'
          ? p.alive && p.id !== props.view.you.id
          : target()?.candidates.includes(p.id),
      ) ?? [],
  )
  const confirm = () => {
    const action = target()
    if (action?.candidates.includes(pick())) {
      props.send({ type: action.type, playerId: pick() })
      setEditing(false)
    } else if (sleep()) props.send({ type: 'sleep' })
  }
  return (
    <section className="taskCard" hidden={!shown()}>
      <div aria-live="polite">
        {done() && shown() && (
          <h2>
            {target()?.chosen ? name(target()?.chosen) + 'さんを選んだよ。' : 'おやすみ。'}
            みんなを待っているよ
          </h2>
        )}
      </div>
      <div hidden={done()}>
        <h2>
          {title().map((part) => (
            <span key={part.index}>
              {part.word === '　' ? (
                <br />
              ) : part.kana ? (
                <ruby>
                  {part.word}
                  <rt>{part.kana}</rt>
                </ruby>
              ) : (
                part.word
              )}
            </span>
          ))}
        </h2>
        <p>{shown() && props.view ? hint(props.view) : ''}</p>
      </div>
      <div className="choices" hidden={done() && props.view?.phase !== 'night'}>
        {faces().map((p) => (
          <button
            key={p.id}
            disabled={done() || !target()?.candidates.includes(p.id)}
            aria-pressed={!done() && !!target() && pick() === p.id}
            onClick={() => setPick(p.id)}
          >
            <Avatar person={p} />
          </button>
        ))}
      </div>
      <button
        className="primary"
        hidden={done()}
        disabled={!sleep() && !target()?.candidates.includes(pick())}
        onClick={confirm}
      >
        {sleep() ? 'おやすみ' : label()}
      </button>
      {done() && target() && (
        <button
          onClick={() => {
            setPick(target()?.chosen ?? '')
            setEditing(true)
          }}
        >
          えらび直す
        </button>
      )}
    </section>
  )
}
