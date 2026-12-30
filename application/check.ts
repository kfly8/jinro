import { personas } from '../domain/npc/personas'
import { names } from '../domain/roles'
import { suspects, type Mind, type Intent } from '../domain/npc/mind'
import { speakersToday, today } from '../domain/npc/conversation'
import { latestMention } from '../domain/npc/mentions'
import { reasons, reasonOf } from '../domain/npc/reasons'
import { questionRules } from '../domain/npc/questions'
import { reactions } from '../domain/npc/reactions'
import { identify, conveys } from '../domain/npc/wording'
import { repeats } from './repetition'
import { builtLines } from './fallback'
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
    .map((p) => ({ p, name: p.name.normalize('NFKC').replace(/\s/g, '') }))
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
function prepare(raw: string, m: Mind, i: Intent) {
  const say = raw.trim()
  const lines = today(m)
  const compact = say.normalize('NFKC').replace(/\s/g, '')
  const text = compact.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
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
function silentAttribution({ mentions, spoken }: Line) {
  for (const { p, after, before } of mentions) {
    if (
      !spoken.has(p.id) &&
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
function wrongTarget({ mentions, target, i }: Line) {
  for (const { p, after, before } of mentions) {
    if (
      p.name !== target &&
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
  const expected = [...mentions(line.m, content.normalize('NFKC').replace(/\s/g, ''))]
  return expected.every(({ p, after }) => !after.startsWith('さん') || refersTo(line, p.name))
}
function incompleteQuestion(line: Line) {
  const { i, say } = line
  if (i.kind !== 'ask') return false
  if (i.name && !hasName(line, i.name)) return true
  if (!requiredNames(line, i.question) || changedFact(line, i.question)) return true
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
  return !requiredNames(line, i.topic) || changedFact(line, i.topic) || !conveys(reactions[kind], say)
}
function changedFact(line: Line, content: string) {
  const { i, mentions: found, target } = line
  const expected = new Set([target, 'name' in i ? i.name : undefined])
  for (const { p } of mentions(line.m, content.normalize('NFKC'))) expected.add(p.name)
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
      p.name === target && /^(?:さん|くん|ちゃん)?に(?:一?票を入れた|投票した|入れた)/.test(after),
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
  if (kind !== 'gut' && changedFact(line, i.why)) return true
  if (kind === 'votedMe' && wrongBallotDirection(line)) return true
  if (fact?.slot && /^(占い師|霊媒師)$/.test(fact.slot) && !say.includes(fact.slot)) return true
  return !conveys(reasons[kind], withoutNames(line))
}
function extraQuestion({ i, say }: Line) {
  const marks = say.match(/[?？]/g)?.length ?? 0
  const asks = say.match(/だれ|誰|どっち|どちら|どうして|なぜ|なんで|どう思|どうやって/g)?.length ?? 0
  if (i.kind === 'ask')
    return marks > 1 || asks > 1 || /[?？].+(?:教えて|聞かせて|かな|かい|ですか)/.test(say)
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
function inventedObservation(line: Line) {
  const { i, target, mentions } = line
  if (!('why' in i) || !target || (i.reasonKind ?? reasonOf(i.why)?.kind) !== 'gut') return false
  // Resolve roster names before consuming first persons, including repeated names.
  if (mentions.some(({ p }) => p.name !== target && !(i.kind === 'answer' && p.name === i.name))) return true
  let rest = withoutNames(line)
  if (!mentions.some((x) => x.p.name === target)) rest = rest.replaceAll(target, '')

  if (/(?:ワン|だべ|っす|にゃ)さん/.test(rest)) return true
  const extra = rest
    .replace(/気になって(?:夜も)?(?:パン|ごはん|おやつ)が(?:喉|のど)を通らない(?:んだ)?/g, '')
    .replace(/[\p{P}\s♪〜]/gu, '')
    .replace(
      /ふぉっふぉ|ただの|ちょっと|少し|なんとなく|なんか|どうも|やっぱり|気がする|気がして|あんた|直感|カン|勘|だけだよ|あのね|だから|理由|入れよう|入れる|投票する|一票|票|する|よって|ねえねえ|ホッホウ|月の夜|クスクス|ふむ|あわわ|ほんとに|だけどなあ|だけど|なんだけど|であります|ですぅ|ですわ|なのだ|だと思う|と思う|わたくし|わたし|あたしゃ|あたし|アタシ|オイラ|おら|うち|アタイ|ぼく|ボク|わし|本官|ワガハイ|候補|さん|かねえ|かしら|かなあ|かも|かのう|かな|じゃが|じゃ|だよ|だが|だぜ|です|気になる|あやしい|怪しい|ワン|だべ|だなあ|っす|にゃ|[のはがになぞよねださぁあえうもで]/g,
      '',
    )
  return !!extra && !isFeelingTemplate(line)
}
function invalidResult({ m, i, say, text }: Line) {
  if (i.kind !== 'claim') return false
  // Bind the stated result to the intended subject, not another clause.
  const start = say.indexOf(i.name)
  const known = m.claims.some((c) => c.from === m.view.you.id && c.role === i.role)
  const announced = known ? (i.role === 'seer' ? /占/ : /霊媒/).test(say) : say.includes(names[i.role])
  if (start < 0 || !announced) return true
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
const rules = {
  hearsay: ({ text }) => text.includes('とのこと'),
  echo: echoesQuestion,
  // A new reading is news, however it is announced.
  repeated: ({ m, say, i }) => i.kind !== 'claim' && repeats(m, say),
  missingJapanese: ({ say }) => !/[ぁ-んァ-ヶ一-龯]/u.test(say),
  controlCharacter: ({ raw }) => /[\p{Cc}\p{Cf}\p{Cs}]/u.test(raw),
  unsafe: ({ text }) =>
    /https?|www|[a-z0-9-]+\.[a-z]{2,}|:\/\/|殺|死|処刑|馬鹿|阿呆|ばか|あほ|しね|きもい|くそ|消えろ|きえろ|うざい|ぶす|ごみ|くず|でぶ|ころす|ころせ|まぬけ|暴力|流血|殴|血まみれ|えろ|せっくす/i.test(
      text,
    ),
  uncertainty: ({ i, text }) =>
    !(i.kind === 'answer' && !i.candidate) &&
    /わから|分から|わかんない|分かんない|迷って|決められな|決め手がな|考え中/.test(text),
  appearance: ({ i, text }) =>
    i.kind !== 'hello' && /帽子|ぼうし|髪|ひげ|眼鏡|めがね|かみかざり|花かざり/.test(text),
  silentAttribution,
  wrongTarget,
  silentSubject,
  missingReason,
  // Both count as a defence, so neither may side with the accusers.
  concession: ({ i, say }) =>
    (i.kind === 'defend' || i.kind === 'object') &&
    /(?:疑い|疑う|うたがう|意見)[^。!！]{0,6}(?:正しい|当たり|もっとも)|に決めた|(?:追放|投票)(?:したい|しよう|すべき|だ(?:$|[。!！]))/.test(
      say,
    ),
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
  unauthorizedClaim: ({ i, text }) => i.kind !== 'claim' && (selfClaim.test(text) || bareClaim.test(text)),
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
      i.kind === 'react'
        ? suspects(m).find((p) => p.name === data.suspect && (p.name === i.name || i.source.includes(p.name)))
            ?.id
        : undefined,
  }
}
