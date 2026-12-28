import { ROLE_IDS, type RoleId, type PlayerView } from '../shared/protocol'
import { annotate, el, ruby } from './dom'

export const roles: Record<RoleId, [string, string, string, string, string, string]> = {
  villager: [
    '村人',
    'むらびと',
    '村',
    '#356553',
    '話を聞いて、投票で人狼を見つけよう。',
    '<path d="M18 80V45L50 20 82 45V80H60V55H40V80ZM8 43L50 10 92 43 87 49 50 22 13 49Z"/><circle cx="50" cy="40" r="6" fill="#dd9142"/>',
  ],
  werewolf: [
    '人狼',
    'じんろう',
    '人狼',
    '#883e37',
    '仲間と相談して、最初の夜の次から毎晩ひとりをおそう。',
    '<path d="M12 10L39 26H61L88 10 82 45 92 57 73 61 70 72 50 90 30 72 27 61 8 57 18 45Z"/><path fill="#372e31" d="M23 43L43 51 40 58 32 56ZM77 43L57 51 60 58 68 56ZM41 72H59L50 82Z"/>',
  ],
  madman: [
    '狂人',
    'きょうじん',
    '人狼',
    '#954633',
    '人狼がだれかは知らない。村をまどわせて人狼を助けよう。',
    '<path fill-rule="evenodd" d="M9 20Q50 46 91 20Q89 76 50 87Q11 76 9 20M21 41Q25 61 44 53Q41 43 21 41M79 41Q75 61 56 53Q59 43 79 41M34 64Q50 85 66 64Q50 72 34 64"/>',
  ],
  seer: [
    '占い師',
    'うらないし',
    '村',
    '#335884',
    '夜にひとりを占い、人狼かどうかわかる。妖狐を占うと妖狐は村を去る。',
    '<circle cx="50" cy="43" r="32"/><path d="M28 73H72L82 86H18Z"/><path fill="#335884" d="M50 14Q52 40 75 43Q52 46 50 70Q47 46 25 43Q47 40 50 14"/>',
  ],
  medium: [
    '霊媒師',
    'れいばいし',
    '村',
    '#37666d',
    'その日に追放された人が人狼かどうかわかる。',
    '<path d="M37 39Q20 20 53 6Q45 22 60 22Q68 35 54 39Q55 28 47 28L44 40ZM34 44H66V78H34ZM14 75H86L72 85H28Z"/><path fill="#da9845" d="M42 44H56V65Q48 74 48 55Z"/>',
  ],
  knight: [
    '騎士',
    'きし',
    '村',
    '#2c5764',
    '夜に自分以外のひとりを守る。同じ人を続けては守れない。',
    '<path d="M50 9L86 22Q88 70 50 91Q12 70 14 22Z"/><path fill="#bf8033" d="M50 19L75 29Q74 62 50 78Z"/><path fill="#2c5764" d="M50 24L59 47 50 68 41 47Z"/>',
  ],
  jester: [
    'てるてる坊主',
    'てるてるぼうず',
    'てるてる坊主',
    '#956022',
    '投票で追放されると、その場でひとり勝ち。',
    '<circle cx="50" cy="31" r="22"/><path d="M39 47H61L82 84 53 77 42 88 18 82Z"/><path fill="#ae4630" d="M34 51H67L80 42 77 60 59 56H34Z"/><g fill="#442e29"><circle cx="42" cy="30" r="3"/><circle cx="58" cy="30" r="3"/></g>',
  ],
  fox: [
    '妖狐',
    'ようこ',
    '妖狐',
    '#a84c25',
    '人狼におそわれても平気。決着のとき村にいればひとり勝ち。',
    '<path d="M48 85Q-9 77 23 12Q21 41 47 40Q66 42 53 10Q114 60 48 85"/><path fill="#f0ac3d" d="M36 68Q18 63 18 42L35 51 37 45 46 61Z"/>',
  ],
  hunter: [
    'ハンター',
    '',
    '村',
    '#62462d',
    '追放されたり、おそわれたりすると、ひとりを選んでいっしょに村を去る。',
    '<path d="M16 85Q10 15 85 16L80 24Q31 25 24 80ZM17 75L75 17 80 20 21 80ZM17 21L21 17 76 72 82 58 89 89 58 82 72 76Z"/>',
  ],
  nekomata: [
    '猫又',
    'ねこまた',
    '村',
    '#43516c',
    '追放なら村のだれか、おそわれたら人狼のだれかといっしょに村を去る。',
    '<path d="M22 13L40 24H60L78 13V44Q76 55 62 57L74 82H26L38 57Q22 53 22 44Z"/><path fill="none" stroke="#fff1ce" stroke-width="7" d="M33 76Q8 72 14 49M67 76Q92 72 86 49"/><path fill="#43516c" d="M30 35H44L41 41ZM70 35H56L59 41Z"/>',
  ],
}
export function roleName(id: RoleId) {
  const [name, kana] = roles[id]
  return kana ? ruby(name, kana) : el('span', '', name)
}
// Only the static illustration catalogue is parsed as SVG. Player strings use append().
function print(body: string) {
  const svg = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`,
    'image/svg+xml',
  )
  return document.importNode(svg.documentElement, true)
}
export function emblem(id: RoleId) {
  const [, , , ink, , shape] = roles[id]
  return print(
    `<circle cx="50" cy="50" r="50" fill="${ink}"/><circle cx="50" cy="50" r="46" stroke="#ffdc94" fill="none"/><g fill="#fff1ce" transform="translate(7 7) scale(.86)">${shape}</g>`,
  )
}
export function description(id: RoleId) {
  return el(
    'article',
    'roleInfo',
    emblem(id),
    el(
      'div',
      '',
      el('h3', '', roleName(id)),
      el('small', '', roles[id][2] + 'チーム'),
      el('p', '', annotate(roles[id][4])),
    ),
  )
}
export function catalogue() {
  return ROLE_IDS.map(description)
}

const hats = [
  'M8 42Q15 5 50 6T92 42L62 25 53 37 36 25Z',
  'M8 42L13 4 38 19H62L87 4 92 42 64 33 50 48 36 33Z',
  'M5 44L50 2 95 44Z',
  'M10 40V16L34 24 50 4 66 24 90 16V40Z',
  'M7 38Q2 6 52 12L81 2 78 15Q93 15 93 38Z',
  'M7 42Q7 6 26 8L50 26 74 8Q93 6 93 42Z',
  'M6 42L24 16 54 13 77 3 69 18 94 42Z',
  'M10 40L20 13H80L90 40Z',
  'M9 40Q12 14 40 13Q50-9 60 13Q88 14 91 40Z',
  'M10 42L25 6 51 35 81 6 90 42Z',
  'M4 41L15 26Q11 6 32 14Q50-3 68 14Q89 6 85 26L96 41Z',
  'M7 40Q-3 11 29 14L50 4 71 14Q103 11 93 40Z',
]
export function avatar(p: PlayerView) {
  const i = p.avatar
  const ink = roles[ROLE_IDS[i % 10]][3]
  const face = ['#ffd597', '#f7e5bd', '#e99c68', '#bd7249'][i % 4]
  return print(`<circle cx="50" cy="50" r="50" fill="${p.alive ? ['#edd196', '#c7d9c4', '#f2b998'][i % 3] : '#51717a'}"/>
 ${p.alive ? `<path fill="${ink}" d="M15 50Q15 12 50 12T85 50V85L50 98 15 85Z"/><rect x="17" y="24" width="66" height="61" rx="28" fill="${face}"/><path fill="${ink}" d="${hats[i]}"/><path fill="#ffce61" d="M13 34H87V41H13ZM27 83L50 89 73 83 71 94 50 100 29 94Z"/>` : '<path fill="#fff5da" d="M17 85V48Q17 12 50 12T83 48V85L66 75 50 86 34 75Z"/>'}
 <g fill="#28232b"><circle cx="36" cy="54" r="5"/><circle cx="64" cy="54" r="5"/></g>
 <path d="M43 66Q50 ${i % 2 ? 76 : 70} 57 66" fill="none" stroke="#462f2b" stroke-width="4" stroke-linecap="round"/>
 ${i % 3 === 2 && p.alive ? '<g stroke="#312530" fill="none" stroke-width="3"><circle cx="34" cy="54" r="12"/><circle cx="66" cy="54" r="12"/><path d="M46 54H54"/></g>' : ''}`)
}
export function cardBack() {
  return print(
    `<circle cx="50" cy="50" r="46" stroke="#ffda84" stroke-dasharray="1 3" fill="none"/><path fill="#ffda84" d="M50 9Q54 43 91 50Q54 54 50 91Q46 55 9 50Q46 45 50 9"/><circle cx="50" cy="50" r="25" stroke="#ffda84" stroke-width="2" fill="#163944"/><path fill="#ffda84" d="M55 32A19 19 0 1 0 69 54A16 16 0 0 1 55 32M62 34L65 40 71 43 65 45 62 52 60 45 54 43 60 40Z"/>`,
  )
}
