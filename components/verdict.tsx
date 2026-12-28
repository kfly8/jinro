'use client'
import { createMemo } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { ballots, verdictText } from '@/components/presentation'
import { Avatar } from './avatar'

export function Verdict(props: { view: RoomView | null }) {
  const shown = createMemo(
    () => !!props.view?.lastVote && ['verdict', 'runoff', 'day', 'ended'].includes(props.view.phase),
  )
  const votes = createMemo(() => ballots(props.view))
  const main = createMemo(() => votes().filter((v) => v.to.id === props.view?.lastVote?.exiled))
  const others = createMemo(() => votes().filter((v) => v.to.id !== props.view?.lastVote?.exiled))
  return (
    <details
      className="votes"
      hidden={!shown()}
      open={props.view?.phase === 'verdict' || props.view?.phase === 'ended'}
    >
      <summary>{props.view?.lastVote?.day}日目の投票結果</summary>
      <h2>{verdictText(props.view)}</h2>
      {main().map((vote) => (
        <div className="support" key={vote.from.id}>
          <Avatar person={vote.from} />
          <span>{vote.random ? '時間切れ' : vote.reason}</span>
        </div>
      ))}
      <details hidden={!others().length}>
        <summary>
          {main().length ? 'ほかの票' : 'みんなの票'}（{others().length}票）
        </summary>
        {others().map((vote) => (
          <div className="ballot" key={vote.from.id}>
            <Avatar person={vote.from} />→<Avatar person={vote.to} />
            <span>{vote.random ? '時間切れ' : vote.reason}</span>
          </div>
        ))}
      </details>
    </details>
  )
}
