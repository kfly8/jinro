'use client'
import { createMemo } from '@barefootjs/client'
import type { PlayerView } from '../shared/protocol'
import { mentions } from '@/components/presentation'
export function MarkedText(props: { text: string; players: PlayerView[] }) {
  const parts = createMemo(() => mentions(props.text, props.players))
  return (
    <span>
      {parts().map((part) => (
        <span key={part.start}>
          {part.text}
          {part.ai && <span className="badge">AI</span>}
        </span>
      ))}
    </span>
  )
}
