import type { Mind } from './strategy'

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
export function opinion(text: string, name: string) {
  let result = 0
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
  const replies = []
  for (const line of lines) {
    const from = line.from!
    const speaker = players.find((p) => p.id === from)
    if (!speaker || line.kind !== 'chat') continue
    const turn = turns.find((t) => t.line === line.id)
    const asked = turns.find(
      (t) =>
        t.kind === 'ask' &&
        t.name === speaker.name &&
        t.line < line.id &&
        !lines.some((e) => e.from === from && e.id > t.line && e.id < line.id),
    )
    let topic = ''
    if (!speaker.isNpc) {
      for (const p of players) {
        const sign = opinion(line.text, p.name)
        if (!sign || p.id === from) continue
        if (!opinions.has(p.id)) opinions.set(p.id, new Map())
        opinions.get(p.id)!.set(from, sign)
        topic = p.name + (sign > 0 ? 'さんのこと、もう少し調べよう' : 'さんを信じてるんだね')
      }
    } else if (turn?.kind === 'doubt' || turn?.kind === 'conclude') {
      topic = turn.name + 'さんのこと、もう少し調べよう'
    }
    if (asked && !speaker.isNpc && !topic && /[？?]/.test(line.text)) continue
    if (!topic && asked && /わからない|分からない|迷った|なんとなく/.test(line.text))
      topic = 'まだ迷ってるんだね'
    if (topic || (asked && (!speaker.isNpc || turn?.kind === 'answer')))
      replies.push({
        speaker,
        line,
        askedBy: asked?.from,
        topic:
          topic ||
          (asked?.topic === 'vote'
            ? '投票のこと、もう一度考えるね'
            : asked?.topic === 'claim'
              ? '役職の話、聞いたよ'
              : '答えてくれてありがとう'),
      })
  }
  return { lines, opinions, replies }
}
