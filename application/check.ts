import { names } from '../domain/roles'
import { suspects, type Mind, type Intent } from '../domain/npc/mind'
import { speakersToday, today } from '../domain/npc/conversation'
import { latestMention } from '../domain/npc/mentions'
import { gut } from '../domain/npc/strategy'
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
  if (!source) return false
  const compact = (line: string) => line.replace(/[\p{P}\s]/gu, '')
  const whole = compact(source.text)
  if ([...whole].length >= 5 && compact(say).includes(whole)) return true
  const chars = [...source.text]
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
  for (const p of m.view.players) {
    const name = p.name.normalize('NFKC').replace(/\s/g, '')
    if (!name || !compact.includes(name)) continue
    const parts = compact.split(name)
    for (let j = 1; j < parts.length; j++) {
      const after = parts[j].split(/[。!?]/)[0]
      const before = parts[j - 1].split(/[。!?]/).at(-1)!

      yield { p, after, before }
    }
  }
}
function prepare(raw: string, m: Mind, i: Intent) {
  const say = raw.trim()
  const lines = today(m)
  const compact = say.normalize('NFKC').replace(/\s/g, '')
  const text = compact.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
  return {
    raw,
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
      (/はなし|話(?:が|は|に)|の話|(?:筋|すじ)が通|言って|いってた|意見|賛成|言うこと|の考え|考えに|主張|発言|言った/.test(
        after.slice(0, 15),
      ) ||
        /(?:賛成|筋が通|意見|言ってた).{0,8}$/.test(before))
    )
      return true
  }
  return false
}
function wrongTarget({ mentions, target }: Line) {
  for (const { p, after, before } of mentions) {
    if (
      p.name !== target &&
      (/^(?:さん|くん|ちゃん)?(?:のこと)?(?:って|は|が|を|も|、)?(?:なんか|ちょっと|少し|一番|いちばん|すごく|やっぱり|かなり|とても|どうも|絶対|きっと)*(?:怪し|あやし|疑|うたが|人狼(?!じゃ|では)|黒|狼|気になる)/.test(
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
function inventedObservation({ i, target, say }: Line) {
  if ('why' in i && i.why === gut && target) {
    // A feeling cannot contain an observation, even with a disclaimer.
    const rest = say
      .replace(target, '')
      .replace('ただの勘', '')
      // Elsewhere a sentence ending can be the name of a player.
      .replace(/(?:ワン|だべ|だなあ|っす|にゃ)(?=[。！!♪…]|$)/g, '')
    const extra = rest
      .replace(/[\p{P}\s♪〜]/gu, '')
      .replace(
        /あのね|だから|理由|入れよう|入れる|投票する|票|一|する|よって|の|ねえねえ|ホッホウ|月の夜|クスクス|ふむ|あわわ|ほんとに|だけどなあ|だけど|なんだけど|であります|ですぅ|ですわ|なのだ|だと思う|と思う|わたくし|わたし|あたしゃ|あたし|アタシ|オイラ|おら|うち|アタイ|ぼく|ボク|わし|本官|ワガハイ|候補|さん|かねえ|かしら|かなあ|かも|かのう|かな|じゃが|じゃ|だよ|だが|だぜ|です|勘で|気になる|あやしい|怪しい|[はがになぞよねださぁう]/g,
        '',
      )
    return !!extra
  }

  return false
}
function invalidResult({ i, say, text }: Line) {
  if (i.kind !== 'claim') return false
  // Bind the stated result to the intended subject, not another clause.
  const start = say.indexOf(i.name)
  if (start < 0 || !say.includes(names[i.role])) return true
  const result = say
    .slice(start + i.name.length)
    .normalize('NFKC')
    .replace(/\s/g, '')
  const match = result.match(/^(?:さん|くん|ちゃん)?(?:は|が|、)?人狼(.*?)[。!♪.]*$/)
  if (!match || /[?]|とは限ら|かも|だったりして|違|ちが|たぶん|多分|もしかして/.test(text)) return true
  if (i.wolf && /ない|ません|じゃな|なかった/.test(text)) return true
  // Trailing off is part of some voices, but a bare 「人狼…」 leaves the result open.
  if (!match[1] && /\.[。!♪.]*$/.test(result)) return true
  if (i.wolf ? !affirmative.has(match[1]) : !negative.test(match[1])) return true
  return false
}
const rules = {
  hearsay: ({ text }) => text.includes('とのこと'),
  echo: echoesQuestion,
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
  incompleteDefence: ({ i, say }) => i.kind === 'defend' && !!i.why && !say.includes(i.why),
  incompleteObjection: ({ i, say, mentions }) =>
    i.kind === 'object' &&
    (!say.includes(i.name) ||
      !/(早|はや|待|まって|まだ|決めつけ)/.test(say) ||
      mentions.some(
        ({ p, after }) =>
          p.name === i.name &&
          /^(?:さん|くん|ちゃん)?(?:に(?:投票|入れ|一票)|を(?:追放|疑)|で決まり|が候補)/.test(after),
      ) ||
      (!!i.why && !say.includes(i.why)) ||
      (!!i.candidate && (i.candidate === i.name || !say.includes(i.candidate) || !i.why))),
  incompleteAnswer: ({ i, say }) =>
    i.kind === 'answer' && !!i.candidate && (!say.includes(i.candidate) || !i.why || !say.includes(i.why)),
  inventedObservation,
  missingSupport: ({ i, say }) =>
    i.kind === 'support' &&
    (!say.includes(i.name) ||
      !/(?:信じ|しんじ)(?:る|て|たい|ます)/.test(say) ||
      /(?:信じ|しんじ)[^。!！]{0,5}(?:な[いかく]|ません|にくい|わけ)/.test(say)),
  incompleteReaction: ({ i, say }) => i.kind === 'react' && (!say.includes(i.topic) || !say.includes(i.name)),
  incompleteQuestion: ({ i, say }) =>
    i.kind === 'ask' && (!say.includes(i.name) || !say.includes(i.question)),
  extraQuestion: ({ i, say }) =>
    /(だれ|誰)が(あやしい|怪しい)と思う/.test(i.kind === 'ask' ? say.replace(i.question, '') : say),
  missingReason: ({ i, say }) =>
    (i.kind === 'doubt' || i.kind === 'conclude') && (!say.includes(i.name) || !say.includes(i.why)),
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
