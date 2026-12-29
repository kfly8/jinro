'use client'
import { createMemo, onMount } from '@barefootjs/client'
import { annotated, readingHint, type Controls } from '@/components/presentation'
import { roles } from '@/components/roles'
import { openDialog, closeDialog } from '@/components/dialogs'
import { Avatar } from './avatar'

export function RoleCard(props: Controls) {
  const id = createMemo(() => props.view?.you.role)
  const info = createMemo(() => {
    const role = id()
    return role ? roles[role] : null
  })
  const confirm = createMemo(() => props.view?.prompts.some((p) => p.type === 'confirmRole'))
  const results = createMemo(
    () =>
      props.view?.results
        .flatMap((r) => {
          const person = props.view?.players.find((p) => p.id === r.id)
          return person ? [{ ...r, person: { ...person, alive: true } }] : []
        })
        .reverse() ?? [],
  )
  const hint = createMemo(() => annotated(readingHint(props.view)))
  const fresh = createMemo(() => {
    const v = props.view
    const last = results()[0]
    return (
      !!v &&
      !!last &&
      ((v.phase === 'morning' && id() === 'seer' && last.day === v.day - 1) ||
        (v.phase === 'verdict' && id() === 'medium' && last.day === v.day))
    )
  })
  const heading = createMemo(() => (id() === 'seer' ? '占いの結果' : '霊媒の結果'))
  onMount(() =>
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) closeDialog('secret')
    }),
  )
  return (
    <section className="reveal" hidden={!props.view?.you.role}>
      {confirm() && (
        <button className="card" onClick={() => openDialog('secret')}>
          <span className="cardBack">
            <svg viewBox="0 0 100 100">
              <use href="#reverse" />
            </svg>
            <small>押して役を見る</small>
          </span>
        </button>
      )}
      {fresh() && (
        <button className="reading" onClick={() => openDialog('secret')}>
          {heading()}
          <small>自分だけで見てね</small>
        </button>
      )}
      <dialog id="secret" className="secret" aria-label="あなたの役">
        {results().length > 0 && <h2>{heading()}</h2>}
        {results().map((r) => (
          <div key={r.day} className="readingRow">
            <small>{r.day ? r.day + '日目' : '最初の夜'}</small>
            <Avatar person={r.person} />
            <b>{r.wolf ? '人狼だった' : '人狼ではなかった'}</b>
            {r.random && <small className="note">えらぶ前に夜が明けたので、おまかせで占ったよ</small>}
          </div>
        ))}
        {hint().length > 0 && (
          <small className="note">
            {hint().map((part) => (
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
          </small>
        )}
        {results().length > 0 && <button onClick={() => closeDialog('secret')}>結果を伏せる</button>}
        <svg viewBox="0 0 260 300" aria-hidden="true">
          <use href={'#portrait-' + id()} />
        </svg>
        <h2>
          <ruby>
            {info()?.[0]}
            <rt>{info()?.[1]}</rt>
          </ruby>
        </h2>
        <strong>{info()?.[2]}チーム</strong>
        <p>{info()?.[4]}</p>
        {confirm() && (
          <button
            className="primary"
            onClick={() => {
              closeDialog('secret')
              props.send({ type: 'confirmRole' })
            }}
          >
            役を確認した
          </button>
        )}
        <button onClick={() => closeDialog('secret')}>カードを伏せる</button>
      </dialog>
    </section>
  )
}
