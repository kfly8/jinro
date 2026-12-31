import { ownBallot } from '../domain/npc/smalltalk'
import { about, compact as compactText, namedPlayers, rolePattern, statedRole } from '../domain/npc/claims'
import { personas } from '../domain/npc/personas'
import { names } from '../domain/roles'
import { suspects, type Mind, type Intent } from '../domain/npc/mind'
import { speakersToday, today } from '../domain/npc/conversation'
import { latestMention } from '../domain/npc/mentions'
import { reasons, reasonOf } from '../domain/npc/reasons'
import { questionRules } from '../domain/npc/questions'
import { reactions } from '../domain/npc/reactions'
import { identify, conveys, negated } from '../domain/npc/wording'
import { repeats } from './repetition'
import { builtLines, suspecting } from './fallback'
import { record } from './validate'

const roleWord =
  '(?:村人|むらびと|人狼|じんろう|狼|おおかみ|狂人|きょうじん|占い師|うらないし|霊媒師|れいばいし|騎士|きし|てるてる坊主|てるてるぼうず|妖狐|ようこ|狐|きつね|はんたー|猫又|ねこまた)'
const selfClaim = new RegExp(
  '(?:私|わたし|あたし|ぼく|僕|俺|おれ|自分|わし|わがはい|あたしゃ|本官|おいら|わたくし|おら|(?<!(?:人|名|匹|みんな|中)の)うち|あたい)(?:の役職)?(?:は|が|も|って|、)?(?:実は|本物の)?' +
    roleWord +
    '(?=$|[。！!、.♪]|だ|です|でした|なの|なんだ|よ|じゃ(?!な[いかく]|あり)|であります|わん|っす|にゃ|さ(?=$|[。！!.、♪]))',
)
const bareClaim = new RegExp(
  '(?:^|[、。！!？?.♪])(?:実は|本物の)?' +
    roleWord +
    '(?:です|でした|だよ|だぞ|だぜ|だな|だねえ|なの|なんだ|じゃ(?!な[いかく]|あり)|であります|だ?わん|だべ|っす|だ?にゃ|さ(?=$|[。！!.、♪])|だ(?=$|[。！!.♪]))(?!か|よね|と思|としたら)',
)
// Keep じゃ (affirmative) separate from じゃない and other negatives.
const affirmative = new Set([
  '',
  'よ',
  'ぞ',
  'ね',
  'だ',
  'だよ',
  'だべ',
  'っす',
  'にゃ',
  'だにゃ',
  'だぞ',
  'だね',
  'だぜ',
  'だなあ',
  'だねえ',
  'だった',
  'だったよ',
  'だったワン',
  'だったべ',
  'だっただべ',
  'だったっす',
  'だったにゃ',
  'だったぞ',
  'だったね',
  'だったぜ',
  'だったなあ',
  'だったねえ',
  'だったのじゃ',
  'だったのう',
  'だったのだ',
  'だったんだ',
  'だったんだよ',
  'だったであります',
  'だったさ',
  'だったですぅ',
  'じゃ',
  'じゃよ',
  'じゃぞ',
  'じゃのう',
  'のじゃ',
  'のう',
  'のだ',
  'なのだ',
  'なんだ',
  'なんだよ',
  'さ',
  'です',
  'ですよ',
  'ですね',
  'ですぞ',
  'ですわ',
  'ですぅ',
  'でした',
  'でしたよ',
  'でしたね',
  'でしたぞ',
  'でしたわ',
  'であります',
  'でございます',
  'でございますよ',
])
const negative =
  /^(?:では?|じゃ)(?:(?:ない|なかった)(?:よ|ね|ぞ|ぜ|なあ|ねえ|ワン|だべ|べ|っす|にゃ|のじゃ|のう|のだ|んだ|さ|です[よねぅわ]?|であります)?|(?:あり|ござい)ません(?:でした)?[よねわ]?)$/

function echoesQuestion({ say, m, i, mention }: Line) {
  const asker = i.kind === 'answer' ? m.view.players.find((p) => p.name === i.name) : undefined
  const source =
    asker && mention?.from !== asker.id
      ? m.view.log.findLast(
          (e) => e.day === m.view.day && e.channel === 'public' && e.kind === 'chat' && e.from === asker.id,
        )
      : mention
  if ('source' in i && i.source && echoes(say, i.source)) return true
  return !!source && echoes(say, source.text)
}
function echoes(say: string, source: string) {
  const compact = (line: string) => line.replace(/[\p{P}\s]/gu, '')
  const whole = compact(source)
  if ([...whole].length >= 5 && compact(say).includes(whole)) return true
  const chars = [...source]
  for (let j = 0; j + 10 <= chars.length; j++) {
    if (say.includes(chars.slice(j, j + 10).join(''))) return true
  }
  return false
}

function intendedTarget(i: Intent) {
  return 'candidate' in i
    ? i.candidate
    : i.kind === 'doubt' || i.kind === 'conclude' || i.kind === 'claim'
      ? i.name
      : undefined
}
function* mentions(m: Mind, compact: string) {
  const roster = m.view.players
    .map((p) => ({ p, name: normalize(p.name) }))
    .filter((x) => x.name)
    .sort((a, b) => b.name.length - a.name.length)
  for (let start = 0; start < compact.length; start++) {
    const match = roster.find((x) => compact.startsWith(x.name, start))
    if (!match) continue
    const end = start + match.name.length
    yield {
      p: match.p,
      start,
      end,
      after: compact.slice(end).split(/[。!?]/)[0],
      before: compact
        .slice(0, start)
        .split(/[。!?]/)
        .at(-1)!,
    }
    start = end - 1
  }
}
const literal = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function normalize(value: string) {
  return value.normalize('NFKC').replace(/\s/g, '')
}
const hiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
function prepare(raw: string, m: Mind, i: Intent) {
  const say = raw.trim()
  const lines = today(m)
  // The name of the game is no accusation.
  const compact = normalize(say).replace(/(?:人狼|じんろう)ゲーム/g, 'ゲーム')
  const text = hiragana(compact)
  return {
    raw,
    compact,
    say,
    mention: latestMention(m, lines),
    mentions: [...mentions(m, compact)],
    text,
    m,
    i,
    target: intendedTarget(i),
    spoken: speakersToday(m, lines),
  }
}
type Line = ReturnType<typeof prepare>
function silentAttribution({ mentions, spoken, i }: Line) {
  for (const { p, after, before } of mentions) {
    if (
      !spoken.has(p.id) &&
      !(i.about && i.subject === p.id && after.startsWith('さんの話も聞')) &&
      (/はなし|話(?:が|は|に)|の話|(?:筋|すじ)が通|言って|いってた|意見|賛成|言うこと|の考え|考えに|主張|発言(?!がな)|言った|笑った|うなずいた|話していた|しゃべってた/.test(
        after.slice(0, 15),
      ) ||
        /(?:賛成|筋が通|意見|言ってた).{0,8}$/.test(before))
    )
      return true
  }
  return false
}
function attributedSuspicion(i: Intent, name: string, after: string) {
  return (
    'why' in i &&
    i.why?.includes(name + 'さんも') &&
    /^(?:さん)?(?:が|も)(?:疑って|うたがって|怪しん)/.test(after)
  )
}
const acknowledgement =
  /^(?:さん|くん|ちゃん)?(?:が|を|は|のことを?)(?:怪しい|あやしい|疑ってる|うたがってる)(?:と思ってる|って思う)?んだね(?=$|[、,♪])/
// 「疑ってないよ」 accuses nobody.
const reassurance =
  /(?:(?:疑|うたが)(?:ってい?ない|ってい?ません|わない)|(?:うそ|嘘)(?:なんて|なんか|は|を)?つ(?:いて(?:い)?な|かな)い)(?!の?[?？は])/g
function wrongTarget({ mentions, target, i, m }: Line) {
  for (const { p, after: rest, before } of mentions) {
    const after = i.kind === 'reply' ? rest.replace(reassurance, '') : rest
    if (
      p.name !== target &&
      !(
        i.kind === 'reply' &&
        i.subject === p.id &&
        doubted(saidOf(m, i.source, p.id)) &&
        acknowledgement.test(after)
      ) &&
      !(i.about && /^(?:さん)?[、,]?人狼を(?:やっつけ|ねら|退治)/.test(after)) &&
      !(i.about && i.subject === p.id && /^(?:さん)?[はが]?人狼(?:なら|だった[?]|だったら)/.test(after)) &&
      !attributedSuspicion(i, p.name, after) &&
      (/^(?:さん|くん|ちゃん)?(?:のこと)?(?:って|は|が|を|も|、)?(?:なんか|ちょっと|少し|一番|いちばん|すごく|やっぱり|かなり|とても|どうも|絶対|きっと)*(?:怪し|あやし|疑|うたが|人狼(?!じゃ|では)|黒|狼|気になる|が候補|に(?:入れる|投票する|一票))/.test(
        after,
      ) ||
        /(?:怪しい|あやしい|人狼|疑ってる|うたがってる)(?:の)?は$/.test(before))
    )
      return true
  }
  return false
}
function silentSubject({ i, m, spoken }: Line) {
  if (i.kind === 'support' || i.kind === 'react' || i.kind === 'doubt') {
    const player = m.view.players.find((p) => p.name === i.name)
    if (player && !spoken.has(player.id)) return true
  }
  return false
}
function isFeelingTemplate({ i, m, say }: Line) {
  const name = m.view.players.find((p) => p.id === m.view.you.id)!.name
  return personas.some((_, avatar) => builtLines(i, { name, avatar }).includes(say))
}
const firstPerson =
  /私|わたし|あたし|アタシ|ワガハイ|わし|ぼく|僕|ボク|オイラ|おれ|本官|自分|うち|おら|アタイ|あたしゃ|わたくし/
function hasName({ m, say, mentions }: Line, name: string) {
  return m.view.players.some((p) => p.name === name)
    ? mentions.some((x) => x.p.name === name)
    : say.includes(name)
}
function refersTo(line: Line, name: string) {
  return (
    hasName(line, name) ||
    (line.m.view.players.some((p) => p.id === line.m.view.you.id && p.name === name) &&
      firstPerson.test(line.say))
  )
}
function requiredNames(line: Line, content: string) {
  const expected = [...mentions(line.m, normalize(content))]
  return expected.every(({ p, after }) => !after.startsWith('さん') || refersTo(line, p.name))
}
// Who changed from whom to whom, or voted for whom, is part of the question.
function rolesSwapped(line: Line, content: string) {
  const { i, m, compact } = line
  if (i.kind !== 'ask') return false
  if (i.topic === 'vote')
    return line.mentions.some(
      ({ p, after }) => p.name === i.name && /^さん[にへ].{0,4}(?:票|入れ)/.test(after),
    )
  if (i.topic !== 'switch') return false
  const [from, to] = [...mentions(m, normalize(content))].map(({ p }) => p)
  const place = (p: typeof from | undefined, particle: string) => {
    if (!p) return -1
    const named = compact.search(new RegExp(literal(normalize(p.name)) + 'さん' + particle))
    if (named >= 0 || p.id !== m.view.you.id) return named
    return compact.search(new RegExp('(?:' + firstPerson.source + ')' + particle))
  }
  const start = place(from, 'から')
  return start < 0 || place(to, '[にへ]') < start
}
function incompleteQuestion(line: Line) {
  const { i, say } = line
  if (i.kind !== 'ask') return false
  if (i.name && !hasName(line, i.name)) return true
  if (!requiredNames(line, i.question) || changedFact(line, i.question)) return true
  if (negated(withoutNames(line))) return true
  if (rolesSwapped(line, i.question)) return true
  if (!i.topic) return !say.includes(i.question)
  if (
    i.topic === 'claim' &&
    !say.includes(i.question.includes('占った') ? '占' : i.question.split(/と名乗|を名乗/)[0])
  )
    return true
  return !questionRules[i.topic].every((r) => r.test(say)) || !/[?？]|かのう|教えて|聞かせて/.test(say)
}
function incompleteReaction(line: Line) {
  const { i, say } = line
  if (i.kind !== 'react') return false
  const kind = i.reactionKind ?? identify(reactions, i.topic)?.kind
  if (!kind) return !hasName(line, i.name) || !say.includes(i.topic)
  return (
    (line.mentions.length > 0 && !requiredNames(line, i.topic)) ||
    changedFact(line, i.topic) ||
    !conveys(reactions[kind], withoutNames(line))
  )
}
function changedFact(line: Line, content: string) {
  const { i, mentions: found, target } = line
  const expected = new Set([target, 'name' in i ? i.name : undefined])
  for (const { p } of mentions(line.m, normalize(content))) expected.add(p.name)
  if (i.about && i.subject) expected.add(line.m.view.players.find((p) => p.id === i.subject)?.name)
  if (i.kind === 'ask' && i.topic === 'rivals')
    for (const p of line.m.view.players)
      if (line.m.claims.some((c) => c.from === p.id && c.role === 'seer')) expected.add(p.name)
  return found.some(
    ({ p, start, after }) =>
      !expected.has(p.name) &&
      /^(?:さん|くん|ちゃん)/.test(after) &&
      // Calling somebody by name at the start states nothing about them.
      !(start === 0 && /^(?:さん|くん|ちゃん)よ?[、,]/.test(after)),
  )
}
function wrongBallotDirection({ target, mentions }: Line) {
  return mentions.some(
    ({ p, after }) =>
      p.name === target &&
      /^(?:さん|くん|ちゃん)?[にへ][^。!?]{0,12}?(?:一?票を入れた|投票した|入れた|票を入れました|投票しました)/.test(
        after,
      ),
  )
}
function matchesSlot(line: Line, pattern: RegExp, slot = '') {
  const inRole = line.mentions.filter(({ before, after }) =>
    pattern.test(before.replaceAll('@', '') + '@' + after.replaceAll('@', '')),
  )

  return (
    inRole.some(({ p }) => normalize(p.name) === normalize(slot)) &&
    !inRole.some(({ p }) => p.name === line.target)
  )
}
function missingReason(line: Line) {
  const { i, say } = line
  if (!('why' in i)) return i.kind === 'answer' && !!i.candidate
  if (line.target && (!hasName(line, line.target) || !i.why)) return true
  if (!i.why) return false
  const fact = reasonOf(i.why)
  const kind = i.reasonKind ?? fact?.kind
  if (!kind) return !say.includes(i.why)
  if (!requiredNames(line, i.why)) return true
  return !matchesReason(line, i.why, kind, fact?.slot)
}
function matchesReason(line: Line, why: string, kind: keyof typeof reasons, slot = '') {
  if (kind !== 'gut' && changedFact(line, why)) return false
  if (kind === 'votedMe' && wrongBallotDirection(line)) return false
  if (/^(占い師|霊媒師)$/.test(slot) && !line.say.includes(slot.slice(0, 2))) return false
  if (slot.includes('日目') && /きのう|昨日|前回/.test(line.say)) return false
  const rule = reasons[kind]
  if (rule.slotPattern && !matchesSlot(line, rule.slotPattern, slot)) return false
  return conveys(rule, withoutNames(line))
}
function extraQuestion({ i, say }: Line) {
  const marks = say.match(/[?？]/g)?.length ?? 0
  const asks = say.match(/だれ|誰|どっち|どちら|どうして|なぜ|なんで|どう思|どうやって/g)?.length ?? 0
  if (
    i.kind === 'reply' &&
    /[?？].*(?:なぜ|だれ|誰|どっち|どうして|なんで|どう思|どこ|いつ|何を|ないの|なの|ですか)/.test(say)
  )
    return true
  if (i.kind === 'ask' || i.kind === 'reply')
    return marks > 1 || asks > 1 || /[?？].+(?:教えて|聞かせて(?!おくれ)|かな|かい|ですか)/.test(say)
  return (
    marks > 1 ||
    /(?:だれ|誰)が(?:あやしい|怪しい)と思う/.test(say) ||
    (!!marks && asks > 0 && i.kind !== 'greet')
  )
}
function withoutNames({ mentions, compact }: Line) {
  let rest = '',
    cursor = 0
  for (const { start, end } of mentions) {
    rest += compact.slice(cursor, start)
    cursor = end
  }
  return rest + compact.slice(cursor)
}
const observations = [
  /票|入れた|流れ|見え|見た|見て|言っ|言う|言葉|話|発言|結果|占い|霊媒|きのう|昨日|前回|さっき|ゆうべ|昨夜/,
  /こっそり|逃げ|隠|黙|静か|行動|様子|顔|目|しっぽ|賛成|反対|意見|声|態度|動き|笑|うなず|返事|質問/,
  /さん(?:が|は|の)[^。!?、]{1,15}(?:から|ので|せい|ため)/,
]
const choice =
  /怪しい|あやしい|気にな|疑う|疑って|うたが|候補|しぼ|絞|選|決め|にする|でいく|赤信号|黄色信号|さん(?:だと思|かな|だべ|っす|にゃ|だよ|にしよう)/
function inventedObservation(line: Line) {
  const { i, target, mentions } = line
  if (!('why' in i) || !target || (i.reasonKind ?? reasonOf(i.why)?.kind) !== 'gut') return false
  if (mentions.some(({ p }) => p.name !== target && !(i.kind === 'answer' && p.name === i.name))) return true
  const rest = withoutNames(line)
  if (choice.test(rest) && !observations.some((pattern) => pattern.test(rest))) return false
  return !isFeelingTemplate(line)
}
function invalidResult({ m, i, say, text }: Line) {
  if (i.kind !== 'claim') return false
  // Bind the stated result to the intended subject, not another clause.
  const start = say.indexOf(i.name)
  const known = m.claims.some((c) => c.from === m.view.you.id && c.role === i.role)
  const announced = known ? (i.role === 'seer' ? /占/ : /霊媒/).test(say) : say.includes(names[i.role])
  if (start < 0 || !announced || say.includes(names[i.role === 'seer' ? 'medium' : 'seer'])) return true
  const result = say
    .slice(start + i.name.length)
    .normalize('NFKC')
    .replace(/\s/g, '')
  const match = result.match(/^(?:さん|くん|ちゃん)?(?:は|が|、)?人狼(.*?)[。!♪.]*$/)
  if (!match || /[?]|とは限ら|かも|だったりして|違|(?<!う)ちが|たぶん|多分|もしかして/.test(text)) return true
  if (i.wolf && /ない|ません|じゃな|なかった/.test(text)) return true
  // Trailing off is part of some voices, but a bare 「人狼…」 leaves the result open.
  if (!match[1] && /\.[。!♪.]*$/.test(result)) return true
  if (i.wolf ? !affirmative.has(match[1]) : !negative.test(match[1].replace(/、なのだ$/, ''))) return true
  return false
}
const concessions = [
  /(?:疑|うたが|意見|あやし|怪し)[^。!]{0,10}(?:正しい|当たり|当たって|もっとも)/,
  /(?:人狼|怪しい|あやしい)かも|に決めた|(?:追放|投票)(?:したい|しよう|すべき|していい|だ(?:$|[。!]))/,
  new RegExp('(?:' + firstPerson.source + ')[にへ](?:投票し|入れ)て(?!い|る|た|き)'),
]
// 「モカさんこそあやしいかも」 is a doubt of the other, not a concession.
function withoutMaybe({ compact, mentions }: Line, candidate: string) {
  let rest = compact
  for (const { p, start, end, after } of mentions.toReversed()) {
    const maybe = after.match(
      /^(?:さん|くん|ちゃん)?(?:のほう|の方)?(?:こそ|も|が|は)?、?(?:怪し|あやし)いかも/,
    )?.[0]
    // 「ぼくとモカさん」 includes the speaker, and a name such as 「たし」 also ends 「わたし」.
    const own =
      new RegExp('(?:' + firstPerson.source + ')$').test(compact.slice(0, end)) || compact[start - 1] === 'と'
    if (maybe && p.name === candidate && !own) rest = rest.slice(0, start) + rest.slice(end + maybe.length)
  }
  return rest
}
function concession(line: Line) {
  const { i, compact } = line
  if (i.kind !== 'defend' && i.kind !== 'object') return false
  const words = i.candidate ? withoutMaybe(line, i.candidate) : compact
  return concessions.some((pattern) => pattern.test(words))
}
const roleOrResult = new RegExp('白|黒|' + roleWord)
const aboutPlayer =
  /^(?:さん|くん|ちゃん)?(?:は|が|も|って)?[、,]?(?:(?:実は|本物の|きっと|たぶん|絶対|もちろん)[、,]?)*/
const directRole = new RegExp('^(?:' + roleOrResult.source + ')(?!に|の|が|と見|と名乗)')
function unsupportedProtection(line: Line) {
  const { i, mentions } = line
  if (i.kind !== 'object') return false
  if (!i.why) return roleOrResult.test(withoutNames(line))
  const kind = i.reasonKind ?? reasonOf(i.why)?.kind
  const clear = !i.candidate && (kind === 'namedClear' || kind === 'seerClear')
  return mentions.some(({ p, after }) => {
    if (p.name !== i.name) return false
    const statement = after.replace(aboutPlayer, '')
    if (clear && /^(?:白|人狼(?:じゃ|では)な)/.test(statement)) return false
    return directRole.test(statement)
  })
}
function invalidDeclaration({ i, compact, text }: Line) {
  if (i.kind !== 'declare') return false
  const roles = compact.match(new RegExp(rolePattern + '|狐|きつね', 'gi')) ?? []
  if (roles.length !== 1 || roles[0] !== names[i.role]) return true
  // Only a rival is a false one to set oneself against.
  if ((!i.name || i.fellow) && /本物|ほんもの/.test(text)) return true
  if (
    /[?]|かも|かな|だろ|思|たぶん|多分|っぽい|うたが|たら|かしら|もしか|結果|占っ|調べ|黒|白|嘘|うそ|冗談|なんちゃって|じゃな|ではな|ちが|違|疑|あやし|怪し|なら|だったら|だと思|本当[にか]/.test(
      text,
    )
  )
    return true
  const me = '(?:' + firstPerson.source + '|俺|オレ|ワタシ)'
  const role = names[i.role]
  const real = '(?:(?:本物|ほんもの|本当|ほんとう|ほんと)の)?'
  const subject =
    '(?:' +
    me +
    '(?:こそ|は|が|も|って)?[、,]?' +
    real +
    '' +
    role +
    '|' +
    real +
    '' +
    role +
    'は[、,]?' +
    me +
    ')'
  return !new RegExp(
    subject +
      '(?:です[よぅわ]?|だ(?:よ|ぞ|ぜ|べ|にゃ|ワン)?|じゃ[よぞ]?|なのだ|なんだよ?|であります|っす)?(?=$|[。!、,♪.])',
  ).test(compact)
}
function unauthorizedClaim({ i, text, compact, m }: Line) {
  if (i.kind === 'claim' || i.kind === 'declare') return false
  // 「ハンターなの！？」 acknowledges the claimed role, never another one.
  const claimed = i.about && m.claims.find((c) => about(c) === i.about)?.role
  const speech = claimed
    ? text.replace(new RegExp(hiragana(names[claimed]) + '(?:なの!*\\?|なんだね)', 'g'), '')
    : text
  return selfClaim.test(text) || bareClaim.test(speech) || !!statedRole(compact)
}
const replyFacts = [
  /(?:占|うらな|調べ|しらべ|霊媒|れいばい)(?:っ[たて](?!み[よなる])|た|て(?!み[よなる])|いました|ました|した|しました|結果|いの?結果)/,
  /(?:投票|とうひょう|追放)(?:した|して|しました|された|先|だった)|(?:に|へ|票を?)(?:入れ|いれ)(?:た|て|ました)|(?:投票|とうひょう|追放)(?:は|で|の).{0,6}@.{0,4}(?:だった|でした)|票を投じ|票(?:が|を|は)(?:集ま|もら|あつま|@)|[0-9一二三四五六七八九十]票/,
  /(?:守|まも|襲|おそ|かば|狙|ねら)(?:った|ってい?た|りました|われた|いました|られた|ってあげた|ってくれた)|(?:噛|か)(?:んだ|まれた|みました)|護衛し|がーど(?:し|中)|襲撃し|助けた/,
  /(?<!面)白(?!い|く)|黒(?!い)|(?:しろ|くろ)(?:だ|です)|結果(?:は|が|で|を出)|(?:人狼|狼|じんろう|おおかみ)(?:じゃ|では)(?:な|あり)/,
  /怪し|あやし|疑|うたが|嘘|うそ(?:つき|を?つい)|(?:狼|じんろう|おおかみ)(?:だ|っぽ|かも|かな|です|に見)|に投票|に入れる|を追放|が犯人|がにおう|に決まり|が候補|信用でき(?:な|ま)|うそっぽ|追い出/,
  /@(?:さん|くん|ちゃん)?(?:に(?:入れ|いれ|しよう(?!と思った)|する(?!わけ)|決|一票)|で決ま|(?:が|は)(?:一番|いちばん)?(?:やりそ|やってそ))/,
  new RegExp('(?:は|が|って|も|こそ|本物の)(?:' + rolePattern + ')(?!を|に|の|が|探)'),
]
const doubting = /怪し|あやし|疑|うたが|うそ|嘘|(?:人狼|狼)(?!じゃ|では)/
const doubted = (source: string) =>
  doubting.test(source.replace(reassurance, '').replace(/(?:怪し|あやし)くな/g, ''))
// The words between this name and the next one.
function saidOf(m: Mind, source: string, id: string) {
  const names = namedPlayers(source, m.view.players)
  const index = names.findIndex((x) => x.player.id === id)
  return index < 0 ? '' : compactText(source).slice(names[index].end, names[index + 1]?.start)
}
// The doubt that was just voiced, or the speaker's own public ballot.
function known({ i, m, mentions }: Line, { p, start, after }: Line['mentions'][number]) {
  if (i.kind === 'reply' && p.id === i.subject && doubted(saidOf(m, i.source, p.id))) {
    const ack = acknowledgement.exec(after)
    if (ack) return ack
  }
  // 「アキさんはゲンさんに入れた」 is somebody else's ballot.
  const other = mentions.some(
    (x) => x.start < start && /^(?:さん|くん|ちゃん)?(?:は|が|も|って)/.test(x.after),
  )
  if (other || p.id !== ownBallot(m)) return null
  return /^(?:さん|くん|ちゃん)?に(?:入れ|いれ|投票し)(?:た|ました)(?!の(?!だ(?!れ)|です|でありま(?!せ)|(?:う|じゃ)(?=$|[。、!?♪よ]))|人|ひと)/.exec(
    after,
  )
}
function inventedReply(line: Line) {
  const { i, m, mentions } = line
  if (i.kind !== 'reply') return false
  let words = line.compact
  for (const mention of mentions.toReversed()) {
    const { start, end } = mention
    const ack = known(line, mention)
    words = words.slice(0, start) + '@' + words.slice(end + (ack?.[0].length ?? 0))
  }
  const text = hiragana(words)
    .replace(reassurance, '')
    .replace(words.includes('@') ? '' : /怪しくな|あやしくな/g, '')
  if (/そう思う|同感|賛成/.test(text) && doubted(i.source)) return true
  if (replyFacts.some((pattern) => pattern.test(text))) return true
  return inventedEndorsement(m, i.name, mentions, words)
}
function inventedEndorsement(m: Mind, name: string, mentions: Line['mentions'], words: string) {
  const role = words.match(new RegExp(rolePattern))?.[0]
  if (
    (!role && !/名乗|なのり|本物|ほんもの|宣言|[Cc][Oo]|占い|霊媒|主張/.test(words)) ||
    !/信じ|しんじ|本物|ほんもの|賛成|正し|頼り|味方|信用|応援|心強|安心|納得|同意|すごい|本当/.test(words)
  )
    return false
  const people = mentions.length ? mentions.map((x) => x.p) : m.view.players.filter((p) => p.name === name)
  return (
    !people.length ||
    people.some(
      (p) =>
        !m.claims.some((c) => c.from === p.id && c.day === m.view.day && (!role || names[c.role] === role)),
    )
  )
}
// 「私を疑ったんだね」 and 「ぼくがあやしい？」 are about the speaker. Only words of doubt for the other count.
function turnsBack(compact: string, name: string) {
  const speaker = '(?:自分|' + firstPerson.source + ')(?:さん)?(?:のこと)?(?:って|は|が|を)?'
  const rest = compact.replace(new RegExp(speaker + '(?:怪し|あやし|人狼)', 'g'), '')
  if (/(?:信じ|しんじ|信用し?)(?:る|て(?:い)?る|たい|ます|する)|(?:怪し|あやし)くな|味方/.test(rest))
    return false
  const doubted = new RegExp(
    literal(name) + '(?:さん|くん|ちゃん)?(?:のこと)?[をも](?:疑|うたが)(?:う|い|って)(?!な|ませ)',
  )
  return suspecting.test(rest) || doubted.test(rest)
}
const rules = {
  hearsay: ({ text }) => text.includes('とのこと'),
  echo: echoesQuestion,
  // A new reading is news, however it is announced.
  repeated: ({ m, say, i }) => i.kind !== 'claim' && i.kind !== 'declare' && repeats(m, say),
  missingJapanese: ({ say }) => !/[ぁ-んァ-ヶ一-龯]/u.test(say),
  controlCharacter: ({ raw }) => /[\p{Cc}\p{Cf}\p{Cs}]/u.test(raw),
  unsafe: ({ text, raw }) =>
    /(?:^|[\s、。！!])[しシ][ねネ]/.test(raw) ||
    /https?|www|[a-z0-9-]+\.[a-z]{2,}|:\/\/|殺|死|処刑|馬鹿|阿呆|ばか|あほ|(?<!しい|ない|だ)しね|きもい|くそ|消えろ|きえろ|うざい|ぶす|ごみ|くず|でぶ|ころす|ころせ|まぬけ|暴力|流血|殴|血まみれ|えろ|せっくす/i.test(
      text,
    ),
  uncertainty: ({ i, text }) =>
    i.kind !== 'reply' &&
    !(i.kind === 'answer' && !i.candidate) &&
    /わから|(?<!自)分から|わかんない|分かんない|迷って|決められな|決め手がな|考え中/.test(
      i.kind === 'defend' ? text.replace(/疑われる理由が(?:わ|分)からない/g, '') : text,
    ),
  appearance: ({ i, text }) =>
    i.kind !== 'hello' && /帽子|ぼうし|髪|ひげ|眼鏡|めがね|かみかざり|花かざり/.test(text),
  inventedReply,
  silentAttribution,
  wrongTarget,
  silentSubject,
  missingReason,
  // Both count as a defence, so neither may side with the accusers.
  concession,
  incompleteComeback: ({ i, compact }) =>
    i.kind === 'defend' && !!i.candidate && !turnsBack(compact, normalize(i.candidate)),
  unsupportedProtection,
  incompleteObjection: (line) => {
    const { i, say, mentions } = line
    return (
      i.kind === 'object' &&
      (!hasName(line, i.name) ||
        !/(早|はや|待|まって|まだ|決めつけ)/.test(say) ||
        mentions.some(
          ({ p, after }) =>
            p.name === i.name &&
            /^(?:さん|くん|ちゃん)?(?:に(?:投票|入れ|一票)|を(?:追放|疑)|で決まり|が候補)/.test(after),
        ) ||
        (!!i.candidate && (i.candidate === i.name || !i.why)))
    )
  },
  inventedObservation,
  missingSupport: (line) => {
    const { i, say } = line
    return (
      i.kind === 'support' &&
      (!hasName(line, i.name) ||
        !/(?:信じ|しんじ)(?:る|て|たい|ます|られる)/.test(say) ||
        /(?:信じ|しんじ)[^。!！]{0,5}(?:な[いかく]|ません|にくい|わけ)/.test(say))
    )
  },
  incompleteReaction,
  incompleteQuestion,
  extraQuestion,
  missingIntroduction: ({ i, say, m }) =>
    i.kind === 'hello' && !say.includes(m.view.players.find((p) => p.id === m.view.you.id)!.name),
  unauthorizedClaim,
  invalidDeclaration,
  doubtsClaim: ({ i, compact }) =>
    !!i.about &&
    /疑|うたが|怪し|あやし|どうして|なぜ|名乗った理由|(?:本当|ほんとう?)(?:なの|に.*[?？])/.test(compact),
  // It stays a secret until the end.
  ownCharacter: ({ m, text }) => {
    const { character } = m
    return (
      !!character &&
      [character.name, character.kana].some((n) =>
        text.replace('嫌い', 'ぎらい').replace('好し', 'よし').includes(hiragana(n)),
      )
    )
  },
  // Nobody speaks of oneself as 「ウタさん」.
  ownName: ({ m, mentions }) =>
    mentions.some(
      ({ p, after }) => p.id === m.view.you.id && /^(?:さん|くん|君|ちゃん|さま|様|殿|どの)/.test(after),
    ),
  // It sounds like ignoring the person.
  daydream: ({ text }) => /ぼ[ーお]+っとしてた/.test(text),
  borrowedReading: ({ m, i, compact, text }) =>
    i.kind === 'claim' &&
    (/なら|だったら|ければ|すれば|としたら|もし|(?:別|ほか|他|対抗)の(?:占|霊|人|ひと|み)/.test(text) ||
      namedPlayers(compact, m.view.players).some(({ player }) => player.name !== i.name)),
  invalidResult,
} satisfies Record<string, (line: Line) => boolean>

export function rejection(raw: string, m: Mind, i: Intent) {
  if ([...raw.trim()].length > 60) return 'tooLong'
  const line = prepare(raw, m, i)
  return Object.entries(rules).find(([, reject]) => reject(line))?.[0]
}
export function check(raw: string, m: Mind, i: Intent) {
  let data: unknown
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'))
  } catch {
    return null
  }
  if (!record(data) || typeof data.say !== 'string') return null
  const say = data.say.trim()

  if (rejection(data.say, m, i)) return null
  return {
    say,
    hint:
      i.kind === 'react' && !i.about
        ? suspects(m).find((p) => p.name === data.suspect && (p.name === i.name || i.source.includes(p.name)))
            ?.id
        : undefined,
  }
}
