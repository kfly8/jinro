'use client'
import { createMemo } from '@barefootjs/client'
import type { Controls } from '@/components/presentation'
import { Avatar } from './avatar'
export function Choices(props: Controls) {
  const target = createMemo(() => props.view?.prompts.find((p) => p.type === 'target' || p.type === 'vote'))
  const candidates = createMemo(
    () => props.view?.players.filter((p) => target()?.candidates.includes(p.id)) ?? [],
  )
  const choose = (id: string) => {
    const p = target()
    if (p?.candidates.includes(id)) props.send({ type: p.type, playerId: id })
  }
  return (
    <section className="choices">
      {candidates().map((p) => (
        <button key={p.id} aria-pressed={target()?.chosen === p.id} onClick={() => choose(p.id)}>
          <Avatar person={p} />
          {target()?.chosen === p.id ? ' ✓' : ''}
        </button>
      ))}
    </section>
  )
}
