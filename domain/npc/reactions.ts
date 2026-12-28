import type { Mind, Intent } from './mind'
import type { discussion } from './conversation'
import type { Topic } from './questions'
type Reply = ReturnType<typeof discussion>['replies'][number]
function ownBallot(m: Mind, reply: Reply) {
  const { speaker, sign } = reply
  if (sign < 0) return 'それならほかの候補を出し合おう'
  const ownVote = m.view.lastVote?.votes.find((t) => t.from === m.view.you.id)
  if (ownVote && /票|入れた/.test(reply.line.text)) {
    const target = m.view.players.find((p) => p.id === ownVote.to)
    if (target?.id === speaker.id) return 'きのうの一票だけで決めず、今日の票も見てね'
    if (target) return target.name + 'さんへの一票だけで決めず、今日の票も見てね'
  }
  return '投票の前に、ほかの候補とも比べてみて'
}
export function consequence(m: Mind, reply: Reply) {
  const { subject, sign, speaker } = reply
  const vote = m.view.lastVote?.votes.find((t) => t.from === speaker.id)
  if (!subject) return vote ? '次の票も前と同じか見てみよう' : 'じゃあ投票の前に候補を一人ずつ出そう'

  if (subject.id === m.view.you.id) return ownBallot(m, reply)
  const name = subject.name + 'さん'
  const report = m.claims.findLast((c) => c.result?.playerId === subject.id)
  if (report) {
    const match = report.result!.isWolf === sign > 0
    return name + (match ? 'の結果と合うね。次の票も見よう' : 'の結果と逆だね。どちらを信じるか考えよう')
  }
  if (reply.askedBy === m.view.you.id && sign > 0 && !vote)
    return name + 'への票が多ければ、理由を比べてみよう'
  if (vote?.to === subject.id)
    return name + (sign > 0 ? 'への票と同じだね。次の票も見よう' : 'に入れた時から考えが変わったんだね')

  const same = m.turns?.filter((t) => t.target === subject.id && t.from !== speaker.id)
  if (sign > 0 && same?.length) return name + 'に票が集まりそう。理由はみんな同じかな'
  return sign > 0 ? name + 'に本当に票が入るか見てみよう' : name + 'に票が集まったら理由を聞こう'
}

export function roomReply(m: Mind, chat: ReturnType<typeof discussion>): Intent | undefined {
  const ask = m.turns?.at(-1)
  if (ask?.kind !== 'ask' || ask.name || ask.from === m.view.you.id) return
  const source = chat.lines.find((e) => e.id === ask.line)
  const speaker = m.view.players.find((p) => p.id === ask.from)
  if (!source || !speaker) return
  const responses: Partial<Record<Topic, string>> = {
    quiet: '静かな人かな。投票まで考えが見えにくいから',
    wolf: 'みんなと同じ人に投票してかくれるかも',
    reveal: '名乗るなら投票前がいいな。結果を比べられるから',
    divine: '票が割れたら、次に票の多い人を占ってほしい',
    rivals: 'どの占い師がだれに投票するか比べよう',
  }
  const topic = ask.topic && responses[ask.topic]
  if (topic) return { kind: 'react', name: speaker.name, source: source.text, topic }
}
