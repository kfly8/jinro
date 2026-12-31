import type { Mind, Intent } from './mind'
import type { discussion } from './conversation'
import { cheers } from './claim-phrases'
import type { Topic } from './questions'
import type { Random } from '../random'
import { phrase, chooseWords, fill } from './wording'

const vote = /票|入れ/
const next = /今度|次|今日|きょう/
const compare = /比べ|くらべ|見比べ/
export const reactions = {
  ...cheers,
  others: phrase([/ほか|別/, /候補|名前/], 'ほかの候補を出し合おう', '別の候補も挙げよう'),
  own: phrase(
    [vote, /だけ|一票/, next],
    '{}だけで決めず、今日の票も見てね',
    '今日の票も見よう。{}だけじゃ早いよ',
  ),
  compare: phrase(
    [vote, /候補/, compare],
    '投票の前に、ほかの候補とも比べてみて',
    '候補を比べてから投票しよう',
  ),
  repeat: phrase(
    [vote, next, /同じ|おんなじ|変わ/],
    '次の票も前と同じか見てみよう',
    '今度の投票で変わるか注目だね',
  ),
  propose: phrase(
    [vote, /候補/, /一人|ひとり/],
    '投票の前に候補を一人ずつ出そう',
    '一人ずつ候補を出してから投票しよう',
  ),
  agrees: phrase(
    [/結果/, /合[うい]|同じ|おんなじ|ぴったり/, vote],
    '{}の結果と合うね。次の票も見よう',
    '票にも注目だね。{}の結果と同じだよ',
  ),
  disagrees: phrase(
    [/結果/, /逆|違|ちが/, /信じ|信用/],
    '{}の結果と逆だね。どちらを信じるか考えよう',
    '{}の結果とちがうね。どっちを信用しようかな',
  ),
  reasons: phrase(
    [vote, /多|集ま/, /理由|わけ/, compare],
    '{}への票が多ければ、理由を比べてみよう',
    '{}に票が集まったら理由を見比べよう',
  ),
  same: phrase(
    [vote, /同じ|おんなじ|合[うい]/, next],
    '{}への票と同じだね。次の票も見よう',
    '{}への投票と合うね。今度も注目だね',
  ),
  changed: phrase(
    [vote, /変わ|ちが|違/],
    '{}に入れた時から考えが変わったんだね',
    '{}に投票した時とは考えがちがうね',
    /変わ(?:ってい?な|らな|りませ)|(?:ちが|違)(?:わな|って(?:い)?な)/,
  ),
  pile: phrase(
    [vote, /集ま|多/, /理由|わけ/, /同じ|一緒/],
    '{}に票が集まりそう。理由はみんな同じかな',
    '{}への票が多くなりそう。理由も一緒かな',
  ),
  watch: phrase(
    [vote, /入る|集ま|行く/, /見|注目/],
    '{}に本当に票が入るか見てみよう',
    '{}に票が行くか注目だね',
  ),
  listen: phrase(
    [vote, /集ま|多/, /理由|わけ/, /聞|たずね/],
    '{}に票が集まったら理由を聞こう',
    '{}への票が多かったら理由をたずねよう',
  ),
  quiet: phrase(
    [/静か|無口/, vote, /見え|読め|わかりにく/],
    '静かな人かな。投票まで考えが見えにくいから',
    '無口な人に注目するよ。票を見るまで考えが読めないもの',
  ),
  wolf: phrase(
    [vote, /同じ|合わせ/, /かくれ|隠れ|まぎれ/],
    'みんなと同じ人に投票してかくれるかも',
    '票をみんなに合わせてまぎれこむかも',
  ),
  reveal: phrase(
    [/名乗|なの|出る/, /票の?前|票する前/, /結果/, compare],
    '名乗るなら投票前がいいな。結果を比べられるから',
    '結果を比べたいから、投票の前に名乗ってほしいな',
  ),
  divine: phrase(
    [/割れ|同じ/, /次|二番/, /占/],
    '票が割れたら、次に票の多い人を占ってほしい',
    '票が割れた時は二番目に多い人を占おう',
  ),
  rivals: phrase(
    [/占い師/, vote, compare],
    'どの占い師がだれに投票するか比べよう',
    '占い師ごとに票の行き先を見比べたいな',
  ),
}
export type ReactionKind = keyof typeof reactions
export function replyTo(
  m: Mind,
  random: Random,
  name: string,
  source: string,
  reactionKind: ReactionKind,
  slot = '',
): Intent {
  const { text, wording } = chooseWords(m, 'react/' + reactionKind, reactions[reactionKind].lines, random)
  return { kind: 'react', name, source, topic: fill(text, slot), slot, wording, reactionKind }
}
type Reply = ReturnType<typeof discussion>['replies'][number]
function ownBallot(m: Mind, { speaker, sign, line }: Reply): [ReactionKind, string?] {
  if (sign < 0) return ['others']
  const ballot = m.view.lastVote?.votes.find((t) => t.from === m.view.you.id && !t.random)
  const target = m.view.players.find((p) => p.id === ballot?.to)
  if (target && /票|入れた/.test(line.text))
    return ['own', target.id === speaker.id ? 'きのうの一票' : target.name + 'さんへの一票']
  return ['compare']
}
function consequence(m: Mind, reply: Reply): [ReactionKind, string?] {
  const { subject, sign, speaker } = reply
  const vote = m.view.lastVote?.votes.find((t) => t.from === speaker.id && !t.random)
  if (!subject) return [vote ? 'repeat' : 'propose']
  if (subject.id === m.view.you.id) return ownBallot(m, reply)
  const name = subject.name + 'さん'
  const report = m.claims.findLast((c) => c.result?.playerId === subject.id)
  if (report) return [report.result!.isWolf === sign > 0 ? 'agrees' : 'disagrees', name]
  if (reply.askedBy === m.view.you.id && sign > 0 && !vote) return ['reasons', name]
  if (vote?.to === subject.id) return [sign > 0 ? 'same' : 'changed', name]
  if (sign > 0 && m.turns?.some((t) => t.target === subject.id && t.from !== speaker.id))
    return ['pile', name]
  return [sign > 0 ? 'watch' : 'listen', name]
}
export function reaction(m: Mind, reply: Reply, random: Random) {
  return replyTo(m, random, reply.speaker.name, reply.line.text, ...consequence(m, reply))
}
const responses: Partial<Record<Topic, ReactionKind>> = {
  quiet: 'quiet',
  wolf: 'wolf',
  reveal: 'reveal',
  divine: 'divine',
  rivals: 'rivals',
}
export function roomReply(m: Mind, chat: ReturnType<typeof discussion>, random: Random): Intent | undefined {
  const ask = m.turns?.at(-1)
  if (ask?.kind !== 'ask' || ask.name || ask.from === m.view.you.id) return
  if (ask.topic === 'reveal' && m.claims.some((c) => c.role === 'seer')) return
  const source = chat.lines.find((e) => e.id === ask.line)
  const speaker = m.view.players.find((p) => p.id === ask.from)
  const kind = ask.topic && responses[ask.topic]
  if (source && speaker && kind) return replyTo(m, random, speaker.name, source.text, kind)
}
