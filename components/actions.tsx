'use client'
import { createMemo } from '@barefootjs/client'
import type { Controls } from '@/components/presentation'
import { openDialog } from '@/components/dialogs'
export function Actions(props: Controls) {
  const ready = createMemo(() => props.view?.prompts.find((p) => p.type === 'readyToVote'))
  const has = (type: string) => props.view?.prompts.some((p) => p.type === type)
  return (
    <div className="actions">
      {has('claim') && <button onClick={() => openDialog('claim')}>役を名乗る</button>}
      {has('confirmRole') && (
        <button className="primary" onClick={() => props.send({ type: 'confirmRole' })}>
          役を確認した
        </button>
      )}
      {has('sleep') && (
        <button className="primary" onClick={() => props.send({ type: 'sleep' })}>
          おやすみ
        </button>
      )}
      {ready() && (
        <button
          className="primary"
          onClick={() => props.send({ type: 'readyToVote', ready: !ready()?.ready })}
        >
          {ready()?.ready ? '準備できた ✓　取り消す' : 'もう投票できる'}
        </button>
      )}
    </div>
  )
}
