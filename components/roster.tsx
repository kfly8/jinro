'use client'
import { createMemo, createSignal } from '@barefootjs/client'
import type { Controls } from '@/components/presentation'
import { roles } from '@/components/roles'
import { Avatar } from './avatar'
import { openDialog, closeDialog } from '@/components/dialogs'
export function Roster(props: Controls) {
  const [kick, setKick] = createSignal('')
  const players = createMemo(
    () =>
      props.view?.players.map((p) => ({
        ...p,
        self: p.id === props.view?.you.id,
        won: props.view?.result?.winners.includes(p.id),
        removable: props.view?.phase === 'lobby' && props.view.you.isHost && !p.isHost && !p.isNpc,
        shown: p.id !== props.view?.you.id || !p.alive || props.view?.phase === 'ended' ? p.role : null,
      })) ?? [],
  )
  const remove = () => {
    if (players().some((p) => p.id === kick() && p.removable)) props.send({ type: 'kick', playerId: kick() })
    closeDialog('kick')
  }
  return (
    <aside className="paper roster">
      <h2>村のみんな　{players().length}人</h2>
      <div className="people">
        {players().map((p) => (
          <div key={p.id} className="person">
            <Avatar person={p} />
            <small>
              {p.self ? '自分 ' : ''}
              {p.isHost ? '部屋主 ' : ''}
              {!p.connected && !p.isNpc ? '接続なし ' : ''}
              {!p.alive ? 'おばけ ' : ''}
              {p.ready ? '準備済み ' : ''}
              {p.won ? '勝ち' : ''}
            </small>
            {p.shown && (
              <ruby>
                {roles[p.shown][0]}
                <rt>{roles[p.shown][1]}</rt>
              </ruby>
            )}
            {p.character && (
              <small className="character">
                <b>
                  {p.character.kana ? (
                    <ruby>
                      {p.character.name}
                      <rt>{p.character.kana}</rt>
                    </ruby>
                  ) : (
                    p.character.name
                  )}
                </b>
                {p.character.habit}
              </small>
            )}
            {p.claim && (
              <small>
                名乗り　
                <ruby>
                  {roles[p.claim][0]}
                  <rt>{roles[p.claim][1]}</rt>
                </ruby>
              </small>
            )}
            {p.removable && (
              <button
                onClick={() => {
                  setKick(p.id)
                  openDialog('kick')
                }}
              >
                外す
              </button>
            )}
          </div>
        ))}
      </div>
      <dialog id="kick" aria-label="席を空ける">
        <p>{players().find((p) => p.id === kick())?.name}を部屋から外しますか？</p>
        <button onClick={remove}>外す</button>
        <button onClick={() => closeDialog('kick')}>やめる</button>
      </dialog>
    </aside>
  )
}
