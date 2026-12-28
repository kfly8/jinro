'use client'
import { createMemo } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { instruction, annotated } from '@/components/presentation'
import { openDialog } from '@/components/dialogs'
export function Instruction(props: { view: RoomView | null }) {
  const text = createMemo(() => annotated(props.view ? instruction(props.view) : ''))
  return (
    <section className="intro">
      <strong>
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
      {props.view?.ai === 'resting' && <small>AIはお休み中</small>}
      {props.view?.you.role && props.view.phase !== 'role' && props.view.phase !== 'ended' && (
        <button onClick={() => openDialog('secret')}>自分の役</button>
      )}
    </section>
  )
}
