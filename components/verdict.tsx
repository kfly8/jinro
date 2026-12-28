'use client'
import { createMemo } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { ballots, tally } from '@/components/presentation'
import { Avatar } from './avatar'
export function Verdict(props: { view: RoomView | null }) {
  const shown = createMemo(
    () => !!props.view?.lastVote && ['verdict', 'runoff', 'ended'].includes(props.view.phase),
  )
  const votes = createMemo(() => ballots(props.view))
  const piles = createMemo(() => tally(props.view))
  // The view does not list unused runoff candidates.
  const unmarked = createMemo(() =>
    props.view?.lastVote?.round === 1
      ? votes().filter((vote) => !piles().some((pile) => pile.person.id === vote.from.id))
      : [],
  )
  return (
    <section className="votes" hidden={!shown()}>
      <h2>{props.view?.lastVote?.round === 2 ? '決選投票' : '投票'}の結果</h2>
      {!props.view?.lastVote?.exiled && (
        <p>{props.view?.lastVote?.round === 1 ? '同じ票数なので決選投票です。' : '追放はありません。'}</p>
      )}
      {piles().map((item) => (
        <div key={item.person.id} className={item.exiled ? 'pile exiled' : 'pile'}>
          <Avatar person={item.person} />
          <span className="tickets" aria-hidden="true">
            {item.marks.map((vote) => (
              <i key={vote.from} />
            ))}
          </span>
          <strong>{item.marks.length}票</strong>
          {item.exiled && (
            <b>
              <ruby>
                追放<rt>ついほう</rt>
              </ruby>
            </b>
          )}
        </div>
      ))}
      <details hidden={!unmarked().length}>
        <summary>0票の人（{unmarked().length}人）</summary>
        <div className="people">
          {unmarked().map((vote) => (
            <div key={vote.from.id}>
              <Avatar person={vote.from} />
            </div>
          ))}
        </div>
      </details>
      <h3>だれに入れた？</h3>
      <div>
        {votes().map((vote) => (
          <div className="ballot" key={vote.from.id}>
            <Avatar person={vote.from} />→<Avatar person={vote.to} />
          </div>
        ))}
      </div>
    </section>
  )
}
