import { declines, onlyOther } from './claims'
import { prompts } from './claim-phrases'
import type { Topic } from './questions'
import type { Mind, Participant, Told, Turn } from './mind'

export function today({ view }: { view: Pick<Mind['view'], 'log' | 'day'> }) {
  return view.log.filter(
    (e) =>
      e.channel === 'public' &&
      e.day === view.day &&
      e.phase === 'day' &&
      (e.kind === 'chat' || e.kind === 'claim') &&
      e.from,
  )
}

export function late(m: Mind) {
  const v = m.view
  return (
    v.phase === 'vote' ||
    v.phase === 'runoff' ||
    (v.phase === 'day' && m.remaining !== null && m.remaining <= m.duration / 3)
  )
}

// Read only simple assertions. Require the predicate to belong to this name,
// and the whole ending to be affirmative (no quoted doubts or questions).
export function opinion(text: string, name: string, everyone: { name: string }[] = []) {
  let result = 0
  // 「ゲンタ」 must not count as 「ゲン」.
  for (const p of everyone) if (p.name !== name && p.name.includes(name)) text = text.replaceAll(p.name, '〇')

  for (const sentence of text.replace(/\s/g, '').split(/[。!！]/)) {
    // A shared predicate applies to each name in 「ゲンもココもあやしい」.
    let clause = sentence
    for (const p of everyone) if (p.name !== name) clause = clause.replaceAll('も' + p.name + 'も', 'も')
    result = assertion(clause, name) ?? result
  }
  return result
}
function assertion(sentence: string, name: string) {
  if (/[?？]|だれ|誰|どうして|なぜ/.test(sentence)) return
  const index = sentence.lastIndexOf(name)
  if (index < 0) return
  const tail = sentence
    .slice(index + name.length)
    .replace(
      /^(?:さん|くん|ちゃん)?(?:のこと)?(?:って|は|が|を|も|、)?(?:ちょっと|少し|すごく|なんか|やっぱり|一番|いちばん|かなり)?/,
      '',
    )
    .split(/[、,]/)[0]
  if (!tail && /(?:怪しい|あやしい|人狼だと思う)のは$/.test(sentence.slice(0, index))) return 1
  if (
    /^(?:あやしい|怪しい|うそ(?:を?ついてる)?|嘘(?:を?ついてる)?|人狼)(?:だ|です)?(?:と思う|とおもう|と思います)?(?:よね|よ|ね|な|ぞ)?$/.test(
      tail,
    )
  )
    return 1
  if (
    /^(?:信じる|しんじる|白(?:だ|です)?|違う|ちがう|人狼じゃない|怪しくない|あやしくない)(?:と思う|とおもう|と思います)?(?:よね|よ|ね|な)?$/.test(
      tail,
    )
  )
    return -1
}
type Opinions = Map<string, Map<string, { value: number; line: number }>>
type Reply = {
  speaker: Participant
  line: ReturnType<typeof today>[number]
  askedBy?: string
  topic?: Topic
  about?: string
  subject?: Participant
  sign: number
}
function humanOpinions(players: Participant[], line: Reply['line'], opinions: Opinions) {
  const from = line.from!
  const readings = players
    .filter((p) => p.id !== from && line.text.includes(p.name))
    .sort((a, b) => line.text.lastIndexOf(a.name) - line.text.lastIndexOf(b.name))
    .map((subject) => ({ subject, sign: opinion(line.text, subject.name, players) }))
    .filter((r) => r.sign)
  if (readings.some((r) => r.sign > 0)) {
    for (const previous of opinions.values()) if (previous.get(from)?.value === 1) previous.delete(from)
  }
  for (const { subject, sign } of readings) {
    if (!opinions.has(subject.id)) opinions.set(subject.id, new Map())
    opinions.get(subject.id)!.set(from, { value: sign, line: line.id })
  }
  return readings.at(-1) ?? { sign: 0 }
}
function isAnswer(
  reply: Reply,
  asked: Turn,
  replies: Reply[],
  turn: Turn | undefined,
  players: Participant[],
) {
  const { speaker, line, subject } = reply
  const from = speaker.id
  return (
    !replies.some((r) => r.speaker.id === from && r.askedBy && r.line.id > asked.line) &&
    (speaker.isNpc
      ? turn?.kind === 'answer'
      : !!subject ||
        answers(
          line.text,
          asked.topic,
          players.filter((p) => p.id !== from).map((p) => p.name),
        ))
  )
}
export function speakersToday(m: Mind, lines = today(m)) {
  return new Set([
    ...lines.map((e) => e.from!),
    ...m.claims.filter((c) => c.day === m.view.day).map((c) => c.from),
  ])
}
function npcOpinion(players: Participant[], turn?: Turn) {
  return {
    subject: turn?.target ? players.find((p) => p.id === turn.target) : undefined,
    sign: turn?.target ? 1 : 0,
  }
}
export function claimLine(m: Mind, line: Reply['line']) {
  return m.claims.some((c) => c.from === line.from && projectedLine(m, c.line) === line.id)
}
function planned(m: Mind, speaker: Participant, line: Reply['line'], told?: Told): Reply | undefined {
  if (!told?.topic) return
  const { topic, about } = told
  return { speaker, line, sign: 0, topic, about, subject: m.view.players.find((p) => p.id === told.subject) }
}
export function discussion(m: Mind) {
  const players = m.view.players.filter((p) => p.alive)
  const lines = today(m)
  const opinions: Opinions = new Map()
  const replies: Reply[] = []
  for (const line of lines) {
    const speaker = players.find((p) => p.id === line.from)
    if (!speaker || line.kind !== 'chat') continue
    const told = m.told?.find((t) => t.line === line.id)
    const plan = planned(m, speaker, line, told)
    // A report counts as a claim; the same words are not an opinion too.
    const reply = told?.reports.length ? plan : spoken(m, speaker, line, plan, replies, opinions)
    if (reply) replies.push(reply)
  }
  return { lines, opinions, replies, players, spoken: speakersToday(m, lines) }
}
function spoken(
  m: Mind,
  speaker: Participant,
  line: Reply['line'],
  plan: Reply | undefined,
  replies: Reply[],
  opinions: Opinions,
) {
  const players = m.view.players.filter((p) => p.alive)
  const turn = m.turns?.find((t) => t.line === line.id)
  const reading = speaker.isNpc ? npcOpinion(players, turn) : humanOpinions(players, line, opinions)
  const reply: Reply = { speaker, line, ...reading }
  const asked = m.turns?.findLast(
    (t) => t.kind === 'ask' && !t.human && t.name === speaker.name && t.line < line.id,
  )
  if (asked && isAnswer(reply, asked, replies, turn, players))
    // 「だれを占ったの？」 may be answered with tonight's plan.
    return { ...(plan ?? answerRecord(reply, asked, m.view.players)), askedBy: asked.from }
  return plan ?? (reply.subject && reply)
}
function answerRecord(reply: Reply, asked: Pick<Turn, 'topic' | 'about'>, players: Participant[]): Reply {
  const { text } = reply.line
  if (!asked.topic || !(asked.topic in prompts) || declines.test(text)) return reply
  const id = onlyOther(text, reply.speaker.id, players)
  const subject = players.find((p) => p.id === id)
  return { ...reply, subject, topic: asked.topic, about: asked.about }
}
function answers(text: string, topic: Topic | undefined, names: string[]) {
  if (/[?？]/.test(text)) return false
  if (/わから|分から|迷って|決めてない|いない|だれも|特にない/.test(text)) return true
  if (topic && topic in prompts)
    return /内緒|ないしょ|ひみつ|秘密|言えない/.test(text) || names.some((n) => text.includes(n))
  if (topic === 'opinion' || topic === 'trust') return names.some((n) => text.includes(n))
  return /から|ので|勘|なんとなく|ため|思う|考え|迷った|投票|占っ|信じ|あやし|怪し/.test(text)
}

export function waitingFor(m: Mind, chat: ReturnType<typeof discussion>, ask: Turn) {
  if (chat.replies.some((r) => r.speaker.name === ask.name && r.askedBy === ask.from && r.line.id > ask.line))
    return false
  if (ask.topic !== 'reading' && ask.topic !== 'outcome') return true
  const id = chat.players.find((p) => p.name === ask.name)?.id
  return !m.claims.some(
    (c) => c.from === id && c.result && c.day === m.view.day && projectedLine(m, c.line) > ask.line,
  )
}
export function projectedLine(m: Mind, line = 0) {
  return m.projectedLines ? (m.projectedLines.get(line) ?? 0) : line
}
export function unanswered(m: Mind, chat: ReturnType<typeof discussion>) {
  const missed = new Set<string>()
  for (const t of m.turns ?? []) {
    if (t.human && m.turns?.some((a) => a.answered && projectedLine(m, a.answered) === t.line)) continue
    if (t.kind !== 'ask' || !t.name || t.at === undefined || m.view.now - t.at < 20000) continue
    const id = m.view.players.find((p) => p.name === t.name)?.id
    if (!id || chat.replies.some((r) => r.speaker.id === id && r.askedBy === t.from && r.line.id > t.line))
      continue
    const later = chat.lines.filter((e) => e.from === id && e.id > t.line)
    if (later.length && !later.some((e) => e.kind === 'claim' || claimLine(m, e))) missed.add(id)
  }
  return missed
}
