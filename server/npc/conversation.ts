import type { Topic } from './questions'
import type { Intent, Mind } from './strategy'

export function today(m: Mind) {
  return m.view.log.filter(
    (e) =>
      e.channel === 'public' &&
      e.day === m.view.day &&
      e.phase === 'day' &&
      (e.kind === 'chat' || e.kind === 'claim') &&
      e.from,
  )
}

export function spoke(m: Mind, id: string) {
  return today(m).some((e) => e.from === id) || m.claims.some((c) => c.day === m.view.day && c.from === id)
}

export function late(m: Mind) {
  const v = m.view
  return (
    v.phase === 'vote' ||
    v.phase === 'runoff' ||
    (v.phase === 'day' &&
      v.endsAt !== null &&
      v.endsAt - v.now <= (m.duration ?? v.settings.daySeconds * 1000) / 3)
  )
}

// Read only simple assertions. Require the predicate to belong to this name,
// and the whole ending to be affirmative (no quoted doubts or questions).
export function opinion(text: string, name: string, everyone: { name: string }[] = []) {
  let result = 0
  // 「ゲンタ」 must not count as 「ゲン」.
  for (const p of everyone) if (p.name !== name && p.name.includes(name)) text = text.replaceAll(p.name, '〇')
  for (const sentence of text.replace(/\s/g, '').split(/[。!！]/)) {
    if (/[?？]|だれ|誰|どうして|なぜ/.test(sentence)) continue
    const index = sentence.lastIndexOf(name)
    if (index < 0) continue
    const tail = sentence
      .slice(index + name.length)
      .replace(
        /^(?:さん|くん|ちゃん)?(?:のこと)?(?:って|は|が|を|も|、)?(?:ちょっと|少し|すごく|なんか|やっぱり|一番|いちばん|かなり)?/,
        '',
      )
      .split(/[、,]/)[0]
    if (!tail && /(?:怪しい|あやしい|人狼だと思う)のは$/.test(sentence.slice(0, index))) result = 1
    if (
      /^(?:あやしい|怪しい|うそ(?:を?ついてる)?|嘘(?:を?ついてる)?|人狼)(?:だ|です)?(?:と思う|とおもう|と思います)?(?:よね|よ|ね|な|ぞ)?$/.test(
        tail,
      )
    )
      result = 1
    if (
      /^(?:信じる|しんじる|白(?:だ|です)?|違う|ちがう|人狼じゃない|怪しくない|あやしくない)(?:と思う|とおもう|と思います)?(?:よね|よ|ね|な)?$/.test(
        tail,
      )
    )
      result = -1
  }
  return result
}

export function discussion(m: Mind) {
  const players = m.view.players.filter((p) => p.alive)
  const lines = today(m)
  const opinions = new Map<string, Map<string, number>>()
  const turns = m.turns ?? []
  const replies: {
    speaker: (typeof players)[number]
    line: (typeof lines)[number]
    askedBy?: string
    subject?: (typeof players)[number]
    sign: number
  }[] = []
  for (const line of lines) {
    const from = line.from!
    const speaker = players.find((p) => p.id === from)
    if (!speaker || line.kind !== 'chat') continue
    const turn = turns.find((t) => t.line === line.id)
    const asked = turns.findLast((t) => t.kind === 'ask' && t.name === speaker.name && t.line < line.id)
    let subject
    let sign = 0
    if (!speaker.isNpc) {
      for (const p of players) {
        const value = opinion(line.text, p.name, players)
        if (!value || p.id === from) continue
        if (!opinions.has(p.id)) opinions.set(p.id, new Map())
        opinions.get(p.id)!.set(from, value)
        subject = p
        sign = value
      }
    } else if (turn?.target) {
      subject = players.find((p) => p.id === turn.target)
      sign = 1
    }
    const answer =
      asked &&
      !replies.some((r) => r.speaker.id === from && r.askedBy && r.line.id > asked.line) &&
      (speaker.isNpc
        ? turn?.kind === 'answer'
        : !!subject ||
          answers(
            line.text,
            asked.topic,
            players.filter((p) => p.id !== from).map((p) => p.name),
          ))
    if (subject || answer)
      replies.push({ speaker, line, askedBy: answer ? asked?.from : undefined, subject, sign })
  }
  return { lines, opinions, replies }
}

function answers(text: string, topic: Topic | undefined, names: string[]) {
  if (/[?？]/.test(text)) return false
  if (/わから|分から|迷って|決めてない|いない|だれも|特にない/.test(text)) return true
  if (topic === 'opinion' || topic === 'trust') return names.some((n) => text.includes(n))
  return /から|ので|勘|なんとなく|ため|思う|考え|迷った|投票|占っ|信じ|あやし|怪し/.test(text)
}

export function unanswered(m: Mind, chat: ReturnType<typeof discussion>) {
  const missed = new Set<string>()
  for (const t of m.turns ?? []) {
    if (t.kind !== 'ask' || !t.name || t.at === undefined || m.view.now - t.at < 20000) continue
    const id = m.view.players.find((p) => p.name === t.name)?.id
    if (!id || chat.replies.some((r) => r.speaker.id === id && r.askedBy === t.from && r.line.id > t.line))
      continue
    const later = chat.lines.filter((e) => e.from === id && e.id > t.line)
    if (later.length && !later.some((e) => e.kind === 'claim')) missed.add(id)
  }
  return missed
}

export function consequence(m: Mind, reply: ReturnType<typeof discussion>['replies'][number]) {
  const { subject, sign, speaker } = reply
  const vote = m.view.lastVote?.votes.find((t) => t.from === speaker.id)
  if (!subject) return vote ? '次の票も前と同じか見てみよう' : 'じゃあ投票の前に候補を一人ずつ出そう'
  if (subject.id === m.view.you.id) {
    if (sign < 0) return 'それならほかの候補を出し合おう'
    const ownVote = m.view.lastVote?.votes.find(t => t.from === subject.id)
    if (ownVote && /票|入れた/.test(reply.line.text)) {
      const target = m.view.players.find(p => p.id === ownVote.to)
      if (target?.id === speaker.id) return 'きのうの一票だけで決めず、今日の票も見てね'
      if (target) return target.name + 'さんへの一票だけで決めず、今日の票も見てね'
    }
    return '投票の前に、ほかの候補とも比べてみて'
  }
  const name = subject.name + 'さん'
  const report = m.claims.findLast((c) => c.result?.playerId === subject.id)
  if (report) {
    const match = report.result!.isWolf === (sign > 0)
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
