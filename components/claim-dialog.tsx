'use client'
import { createSignal, createMemo, createEffect } from '@barefootjs/client'
import { ROLE_IDS, type RoleId } from '../shared/protocol'
import { claimWolf, type Controls } from '@/components/presentation'
import { closeDialog } from '@/components/dialogs'
import { Avatar } from './avatar'
import { RoleArt } from './role-art'
export function ClaimDialog(props: Controls) {
  const [role, setRole] = createSignal<RoleId>('villager')
  const [target, setTarget] = createSignal('')
  const [wolf, setWolf] = createSignal(false)
  const enabled = createMemo(() => props.view?.prompts.some((p) => p.type === 'claim'))
  const people = createMemo(() => props.view?.players.filter((p) => p.id !== props.view?.you.id) ?? [])
  const canReport = createMemo(() => role() === 'seer' || role() === 'medium')
  createEffect(() => {
    if (!enabled()) {
      closeDialog('claim')
      setTarget('')
      setRole('villager')
      setWolf(false)
    }
  })
  const submit = () => {
    if (!enabled()) return
    const result =
      canReport() && people().some((p) => p.id === target())
        ? { playerId: target(), isWolf: wolf() }
        : undefined
    props.send({ type: 'claim', role: role(), result })
    closeDialog('claim')
  }
  return (
    <dialog id="claim" aria-label="役を名乗る">
      <form method="dialog" className="row">
        <h2>役を名乗る</h2>
        <button>閉じる</button>
      </form>
      <div className="choices">
        {ROLE_IDS.map((id) => (
          <button
            key={id}
            aria-pressed={role() === id}
            onClick={() => {
              setRole(id)
              setTarget('')
            }}
          >
            <RoleArt role={id} />
          </button>
        ))}
      </div>
      <section hidden={!canReport()}>
        <h3>結果も伝える？</h3>
        <div className="choices">
          <button aria-pressed={!target()} onClick={() => setTarget('')}>
            結果は言わない
          </button>
          {people().map((p) => (
            <button
              key={p.id}
              aria-pressed={target() === p.id}
              onClick={() => {
                setTarget(p.id)
                setWolf(claimWolf(props.view, role(), p.id))
              }}
            >
              <Avatar person={p} />
            </button>
          ))}
        </div>
        <div className="line" hidden={!target()}>
          <button aria-pressed={!wolf()} onClick={() => setWolf(false)}>
            人狼ではない
          </button>
          <button aria-pressed={wolf()} onClick={() => setWolf(true)}>
            人狼
          </button>
        </div>
      </section>
      <button className="primary" onClick={submit}>
        みんなに伝える
      </button>
    </dialog>
  )
}
