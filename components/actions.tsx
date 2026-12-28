'use client'
import { createMemo } from '@barefootjs/client'
import type { Controls } from '@/components/presentation'
import { openDialog } from '@/components/dialogs'
export function Actions(props: Controls) {
  const ready = createMemo(() => props.view?.prompts.find((p) => p.type === 'readyToVote'))
  const next = createMemo(() => props.view?.prompts.some((p) => p.type === 'next'))
  return (
    <div className="actions">
      {props.view?.prompts.some((p) => p.type === 'claim') && (
        <button onClick={() => openDialog('claim')}>役を名乗る</button>
      )}
      {next() && (
        <button className="primary" onClick={() => props.send({ type: 'next' })}>
          つぎへ
        </button>
      )}
      {ready() && (
        <button
          className="primary"
          onClick={() => props.send({ type: 'readyToVote', ready: !ready()?.ready })}
        >
          {ready()?.ready ? '取り消す' : '話し合いを終える'}
          <small>あと{props.view?.waiting}人</small>
        </button>
      )}
    </div>
  )
}
