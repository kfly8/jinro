'use client'
import { createMemo, onMount } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { roles } from '@/components/roles'
import { openDialog, closeDialog } from '@/components/dialogs'
export function RoleCard(props: { view: RoomView | null }) {
  const id = createMemo(() => props.view?.you.role)
  const info = createMemo(() => {
    const role = id()
    return role ? roles[role] : null
  })
  onMount(() =>
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) closeDialog('secret')
    }),
  )
  return (
    <section className="reveal">
      {props.view?.phase === 'role' && id() && (
        <button className="card" onClick={() => openDialog('secret')}>
          <span className="cardBack">
            <svg viewBox="0 0 100 100">
              <use href="#reverse" />
            </svg>
            <small>押して役を見る</small>
          </span>
        </button>
      )}
      <dialog id="secret" className="secret" aria-label="あなたの役">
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
        <button onClick={() => closeDialog('secret')}>カードを伏せる</button>
      </dialog>
    </section>
  )
}
