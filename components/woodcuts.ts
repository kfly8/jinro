// The server prints this sprite once. No text, user data, or network assets enter the plate.
import { ROLE_IDS, type RoleId, type Team } from '../shared/protocol'
import { roles } from './roles'

const cream = '#ffedbf',
  gold = '#f6bd57',
  red = '#b64c32',
  black = '#182e38',
  teal = '#22675f',
  white = '#fff7dd'
const path = (ink: string, d: string) => `<path fill="${ink}" d="${d}"/>`
const circle = (ink: string, x: number, y: number, r: number) =>
  `<circle fill="${ink}" cx="${x}" cy="${y}" r="${r}"/>`
const group = (t: string, body: string) => `<g transform="${t}">${body}</g>`
const mirror = (w: number, body: string) => body + group('translate(' + w + ' 0) scale(-1 1)', body)
const star = (x: number, y: number, k: number) =>
  group(`translate(${x} ${y}) scale(${k})`, path(gold, 'M0-12Q2-1 10 0Q2 2 0 12Q-2 1-10 0Q-1-1 0-12'))
const many = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')

function human(back: string, skin: string, hair: string, coat: string, cut: string, trim: string) {
  return (
    circle(back, 50, 50, 50) +
    path(coat, 'M14 85Q50 53 86 85Q50 116 14 85') +
    path(hair, 'M14 55Q6 12 50 12T86 55V73H14Z') +
    circle(skin, 50, 52, 31) +
    mirror(100, circle(skin, 20, 55, 6) + circle(black, 37, 52, 4) + circle('#e88a61', 30, 63, 4)) +
    path('#76352a', 'M43 66Q50 70 57 66Q50 77 43 66') +
    path(hair, cut) +
    trim
  )
}
const spectacles =
  mirror(100, '<circle cx="36" cy="52" r="11" stroke="#263338" stroke-width="4" fill="none"/>') +
  path(black, 'M46 50H54V54H46Z')
const faces = [
  human(
    '#efcd88',
    '#ffdda2',
    '#63372a',
    red,
    'M17 59V21H81V48L67 32 63 42 39 33 34 41 25 39Z',
    path('#bd3924', 'M10 37Q15 4 46 6L77 2 69 11Q86 18 88 37Z') +
      path('#ea6541', 'M7 30H91V40H7Z') +
      star(70, 34, 0.78),
  ),
  human(
    '#66a69d',
    '#a95837',
    black,
    cream,
    'M15 29L31 14 62 11 86 37 66 32 53 41 42 33 34 42Z',
    mirror(100, circle(black, 19, 24, 17) + path(gold, 'M8 32L29 18 34 24 11 39Z') + circle(gold, 17, 64, 5)),
  ),
  human(
    '#a6c6c0',
    '#f0b67c',
    white,
    '#376379',
    'M14 49Q4 11 41 15L58 9Q88 12 86 48L70 32 55 38 42 29Z',
    path(white, 'M17 55Q32 71 50 59Q70 70 82 55Q84 87 50 98Q14 87 17 55') +
      path('#874b38', 'M42 73H58L50 80Z') +
      spectacles,
  ),
  circle('#efbd74', 50, 50, 50) +
    path(teal, 'M7 75L20 6 45 25 66 19 82 7 95 69Q62 121 7 75') +
    mirror(100, circle(cream, 32, 48, 21) + circle(black, 34, 48, 10) + circle(white, 32, 45, 3)) +
    path(gold, 'M42 52H58L50 66ZM25 73L50 81 75 73 50 93Z'),
  human(
    '#b5d1b2',
    '#f8cc96',
    '#563e2f',
    teal,
    'M15 70V23H84V70L72 41 42 30 29 46 24 40Z',
    path('#db9d32', 'M3 43L28 12H71L97 43Z') +
      path('#876033', 'M18 33H82L90 41H10Z') +
      path(cream, 'M31 78L50 85 69 78 50 99Z'),
  ),
  human(
    '#e7ad89',
    '#753e2e',
    '#292838',
    gold,
    'M14 62Q-2 32 25 22Q29 2 50 9Q75 2 77 22Q100 31 86 57L73 37 61 44 48 38 38 44 26 38Z',
    mirror(100, circle(gold, 17, 67, 6)) +
      path('#56aaa3', 'M13 27Q53 4 88 30L85 39Q52 20 14 36Z') +
      star(51, 22, 1),
  ),
  circle('#689798', 50, 50, 50) +
    path('#b55833', 'M11 8L41 24H59L89 8 87 65 50 95 13 65Z') +
    mirror(100, path(cream, 'M11 42L39 55 50 75V95L12 65Z') + path(black, 'M22 38L41 44 37 51Z')) +
    path(black, 'M40 70H60L50 80Z'),
  human(
    '#dba275',
    '#f9c494',
    '#dad9c5',
    '#973939',
    'M11 47Q-6 27 24 22Q32 7 50 8Q85 7 90 41Q63 40 47 25Q36 43 11 47',
    circle(cream, 50, 14, 14) + spectacles + path('#b14d32', 'M26 73L50 85 74 73 68 93H32Z'),
  ),
  human(
    '#90b6bf',
    '#e59c65',
    '#763a22',
    '#31506a',
    'M15 48V22H76L86 50 69 35 58 42 48 35 32 42 25 35Z',
    path('#2d5070', 'M10 31L25 13 59 3 83 24 93 41 13 38Z') +
      path(gold, 'M9 31L94 33V40L8 38Z') +
      circle(white, 58, 9, 8) +
      path('#703826', 'M24 69Q43 60 50 66Q58 59 76 69L64 75 50 70 37 75Z'),
  ),
  circle('#e8a486', 50, 50, 50) +
    mirror(100, path('#fff5de', 'M20 48Q-1-3 20 1Q38 8 39 45Z') + path('#e99076', 'M24 36L16 9 32 33Z')) +
    circle(white, 50, 61, 35) +
    mirror(100, circle(black, 35, 55, 5) + circle('#eca88c', 29, 67, 5)) +
    path('#a15650', 'M44 65H56L50 71Z') +
    path(teal, 'M25 81L50 90 75 81 67 98H33Z'),
  human(
    '#ffc568',
    '#b96342',
    '#442b2e',
    '#b65330',
    'M15 53L10 26 28 11 61 6 88 21V60L70 31 62 40 54 25 27 39Z',
    path('#336a60', 'M12 33L88 19V30L13 43Z') +
      path(cream, 'M76 26L84 3 91 8 85 26Z') +
      mirror(100, circle(gold, 18, 63, 4)),
  ),
  human(
    '#8ebaaa',
    '#ffd596',
    '#242e35',
    '#824332',
    'M12 80L9 33 23 13 64 9 90 30 87 78 71 80 75 39 59 40 55 29 52 41H25L31 80Z',
    circle(red, 76, 23, 13) + star(76, 23, 0.85) + path(gold, 'M41 83H59L50 96Z'),
  ),
  circle('#a6c6c0', 50, 50, 50) +
    path(red, 'M24 71H76L72 89Q50 97 28 89Z') +
    circle(gold, 50, 91, 6) +
    mirror(100, path('#60372e', 'M35 23Q12 13 10 35Q0 42 7 54Q1 74 17 71Q31 79 32 55Z')) +
    path(
      '#a55e3e',
      'M21 51Q14 33 27 28Q23 12 40 15Q50 2 61 16Q79 11 76 28Q88 32 79 51Q88 83 50 84Q12 83 21 51',
    ) +
    mirror(100, circle(black, 34, 45, 5) + circle(cream, 33, 43, 1.5) + circle(cream, 43, 64, 15)) +
    path(red, 'M44 68H56Q56 88 46 78Z') +
    path(black, 'M40 57Q50 52 60 57Q58 64 52 65Q57 71 64 65Q60 75 50 68Q40 75 36 65Q43 71 48 65Q42 64 40 57'),
  circle('#efbd74', 50, 50, 50) +
    path('#2d5070', 'M45 27Q27 23 25 8Q40 8 47 21L48 6Q59 12 56 28M30 61L4 59 19 73 9 75 31 85Z') +
    circle('#387ca1', 49, 56, 36) +
    path(cream, 'M79 44Q75 61 56 64Q37 69 39 90Q65 98 80 74Q90 58 79 44') +
    path('#2d5070', 'M55 55Q32 45 15 68L27 67 21 77Q48 82 55 55') +
    path('#8ebaaa', 'M47 59L29 64Q38 55 47 59') +
    circle(black, 63, 40, 6) +
    circle(white, 65, 38, 2) +
    path(red, 'M79 39L97 48 79 54Z') +
    star(19, 29, 0.8),
  circle('#8ebaaa', 50, 50, 50) +
    mirror(100, circle('#60372e', 24, 24, 12) + circle('#a55e3e', 24, 24, 7)) +
    path(teal, 'M20 71H80L71 91L48 98L26 90Z') +
    path('#60372e', 'M10 56Q12 17 50 17Q88 17 90 56Q94 84 50 85Q6 84 10 56') +
    mirror(100, path(gold, 'M25 39L34 35L36 38Z') + circle(black, 31, 47, 4) + circle(cream, 30, 46, 1)) +
    path(cream, 'M25 66Q26 49 50 49Q74 49 75 66Q75 81 50 81Q25 81 25 66') +
    path(black, 'M36 57Q50 50 64 57Q64 67 52 68V72L61 69Q50 81 39 69L48 72V68Q36 67 36 57') +
    path('#81af63', 'M46 86Q52 74 79 78Q66 98 46 86') +
    path(teal, 'M41 87L69 81L48 89Z'),
  circle('#2d5070', 50, 50, 50) +
    path('#d97b38', 'M40 87Q80 74 65 52Q40 22 66 10Q89 5 96 39Q106 81 60 94Z') +
    path(cream, 'M54 33Q52 11 73 10Q98 13 95 50Q83 12 68 25Q62 31 73 44Q52 42 54 33') +
    path('#824332', 'M70 30Q95 30 87 61Q84 35 70 30M66 49Q88 65 57 85Q76 63 66 49') +
    mirror(76, path('#d97b38', 'M17 45L13 18L20 23L22 14L33 35Z') + path('#824332', 'M19 28L28 35L20 39Z')) +
    path('#d97b38', 'M13 51Q13 30 38 29Q63 30 63 51Q82 78 38 84Q0 81 6 60Z') +
    mirror(76, circle(cream, 22, 65, 15) + circle(black, 24, 47, 6) + circle(white, 23, 45, 2)) +
    path(cream, 'M25 66L38 55L51 66V78H25Z') +
    path(black, 'M31 55Q38 52 45 55L38 62Z') +
    path(gold, 'M37 77H61Q61 91 49 96Q37 91 37 77') +
    path('#60372e', 'M34 79Q34 69 47 69L50 62L54 64L51 69Q63 69 64 79Z') +
    path(cream, 'M41 81H45L47 90Z'),
  circle('#ba7866', 50, 50, 50) +
    path(red, 'M24 69H76L70 87H30Z') +
    path(cream, 'M16 42L19 13L40 28H60L81 13L84 42Q99 79 50 81Q1 79 16 42') +
    path('#df8434', 'M16 42L19 13L40 28L48 28Q43 55 14 58Z') +
    path(black, 'M55 28H60L81 13L84 42L86 54Q65 52 55 28M66 78Q69 61 86 58Q84 73 66 78') +
    mirror(
      100,
      path('#e69a7e', 'M22 22L33 31L21 36Z') +
        path(gold, 'M23 47L42 49Q31 63 23 47') +
        path(black, 'M21 44L43 48L35 50L33 55L31 50Z M5 54L30 60L6 58Z M8 69L30 63L10 72Z'),
    ) +
    path(black, 'M44 57H56L51 62Q54 68 61 63Q58 72 50 66Q42 72 39 63Q46 68 49 62Z') +
    circle(gold, 50, 88, 9) +
    path(black, 'M42 84H58V86H42Z M49 91H51V97H49Z') +
    circle(black, 50, 91, 2.5),
]
const ghost =
  circle('#426875', 50, 50, 50) +
  path(white, 'M17 85V48Q17 12 50 12T83 48V85L66 75 50 86 34 75Z') +
  mirror(100, circle(black, 36, 50, 5) + circle('#ffad87', 30, 61, 4)) +
  path(black, 'M42 61Q50 67 58 61Q50 78 42 61')

const shoulders = (ink: string) =>
  path(ink, 'M12 300L33 212 105 166H155L226 212 248 300Z') +
  mirror(260, path('#ffffff22', 'M33 212L86 191 52 300H12ZM62 300L87 221 78 300Z')) +
  path(gold, 'M69 194L130 227 191 194 130 239Z')
const eyes = mirror(260, path(black, 'M91 131Q105 124 116 132L111 141 101 140Z') + circle(cream, 106, 133, 2))
const face = (skin: string, hair: string) =>
  path(hair, 'M58 203V112Q60 48 130 48T202 112V203Z') +
  path(skin, 'M74 118Q80 72 130 74Q189 74 184 136L174 165 130 194 86 165Z') +
  eyes +
  path('#a25236', 'M130 136L119 153H132ZM118 164H142L130 171Z') +
  path(hair, 'M67 138L62 92 97 56H155L204 96 188 155 165 102 154 115 142 94 79 124Z')
const beast = (ink: string, fur: string) =>
  shoulders(black) +
  path(
    ink,
    'M28 39L98 75 159 75 232 39 219 140 239 165 210 166 218 189 181 185 130 238 79 185 42 189 50 166 21 165 41 140Z',
  ) +
  mirror(
    260,
    path(fur, 'M38 135L90 153 130 203V237L81 189 48 177 66 172ZM49 67L82 86 56 104Z') +
      path(gold, 'M65 115L111 129 107 139 86 137Z') +
      circle(black, 96, 131, 5),
  ) +
  path(black, 'M111 181L149 181 130 203Z')
const lantern = (x: number, y: number) =>
  group(
    `translate(${x} ${y})`,
    circle('#fdea8644', 0, 0, 46) +
      path(black, 'M-25-29L0-49 25-29 19 31H-19Z') +
      path(gold, 'M-16-23H16L12 22H-12Z') +
      path(white, 'M0-19L7 7 0 15-7 6Z'),
  )
const portraits: Record<RoleId, string> = {
  villager:
    shoulders(teal) +
    face('#efac71', '#603d2a') +
    path('#d39431', 'M10 115L70 88 95 44H165L190 88 250 115Z') +
    path(red, 'M70 88L77 74H183L190 88Z') +
    path(cream, 'M32 216L122 266 219 208 198 300H61Z') +
    lantern(172, 244),
  werewolf:
    beast('#334352', '#a2b7b2') +
    path('#617882', 'M101 88L130 99 159 88 130 157Z') +
    mirror(260, path('#698891', 'M39 188L75 202 84 236 55 207 57 229Z')),
  madman:
    shoulders(red) +
    face('#cd7c52', '#392c36') +
    path(black, 'M50 110Q68 34 112 70Q156 8 206 67L190 90 174 77 168 115Z') +
    path(cream, 'M49 99Q130 143 211 99L188 166 130 200 72 166Z') +
    eyes +
    path(red, 'M101 158Q130 173 159 158Q130 202 101 158') +
    mirror(260, path(gold, 'M62 187L130 228 105 259Z') + circle(cream, 103, 259, 6)),
  seer:
    shoulders('#244370') +
    face('#bc6c47', black) +
    path('#254471', 'M31 219L56 85 129 23 205 86 229 219 191 186 172 107 130 76 89 107 67 183Z') +
    star(130, 60, 1.5) +
    circle(gold, 130, 250, 53) +
    circle('#a5dcd0', 130, 250, 49) +
    circle('#d5f4df', 120, 238, 31) +
    star(130, 249, 2.8) +
    mirror(260, path('#ba6645', 'M40 300L63 230 86 262 114 276 93 294Z')),
  medium:
    shoulders('#ece0b4') +
    face('#e7a166', '#202e37') +
    path(white, 'M62 90L130 50 198 90 195 111 130 73 65 111Z') +
    path(red, 'M124 71H138V115L130 124 124 115ZM64 188L132 240 194 189 137 264Z') +
    lantern(51, 206) +
    lantern(209, 206) +
    mirror(260, path('#cae9d9', 'M44 148Q10 123 36 85Q32 114 54 118Q71 139 44 148')),
  knight:
    shoulders('#687f81') +
    path(red, 'M123 99Q90 20 177 24L231 64 164 48 150 90Z') +
    path('#d6d9c3', 'M61 162V99Q130 15 199 99V162L130 210Z') +
    path(black, 'M65 111L130 134 195 111 177 147 130 164 83 147Z') +
    path('#879e99', 'M130 57L141 121 215 102 207 119 141 144 130 209Z') +
    mirror(260, path(gold, 'M85 127L112 139 95 139Z')) +
    path('#315260', 'M79 300L67 219 130 195 193 219 181 300Z') +
    star(130, 251, 3),
  jester:
    path(black, 'M127 0H133V85H127Z') +
    path(cream, 'M100 153L160 153 229 283 169 267 132 298 75 270 31 284Z') +
    path('#e2bc73', 'M124 192L103 278 132 298ZM151 170L168 268 202 276Z') +
    circle(white, 130, 116, 68) +
    mirror(260, circle(black, 108, 121, 5) + circle('#f7b183', 92, 137, 7)) +
    path(red, 'M95 178H164V194H95ZM164 180L216 155 198 195 224 225 167 190Z') +
    circle(gold, 130, 196, 15) +
    path('#b96939', 'M114 148Q130 160 146 148Q130 172 114 148'),
  fox:
    mirror(
      260,
      path(gold, 'M99 300Q4 300 10 169Q72 184 99 300') + path(cream, 'M10 169Q39 183 53 210L18 219Z'),
    ) +
    group('translate(29 6) scale(.78)', beast('#de7430', white)) +
    path(cream, 'M107 80L130 101 153 80 130 133Z') +
    path(gold, 'M70 228L130 261 190 228 174 300H86Z') +
    star(130, 233, 1.6),
  hunter:
    shoulders('#63422e') +
    face('#b66743', '#402c26') +
    path(teal, 'M25 106L62 81 93 49 161 52 195 86 239 112Z') +
    path(cream, 'M171 83L216 14 230 40 191 84Z') +
    path('#573628', 'M75 132L102 157 130 149 158 157 185 132 178 193 130 226 82 193Z') +
    path(gold, 'M41 299L206 148 190 143 235 122 222 173 212 157 61 299Z') +
    '<path d="M36 171Q204 155 220 310L36 171" fill="none" stroke="#edbb72" stroke-width="7"/>',
  nekomata:
    mirror(
      260,
      '<path d="M104 284Q18 267 29 199Q31 180 42 193" fill="none" stroke="#ffdf9c" stroke-width="24"/>',
    ) +
    group('translate(33 9) scale(.75)', beast('#f5d090', '#fff5dc')) +
    mirror(260, path(black, 'M72 116L116 125 98 135ZM3 136L83 148 9 141ZM9 165L86 155 12 172Z')) +
    path(red, 'M69 172Q130 217 191 172L188 194Q130 235 72 194Z') +
    circle(gold, 130, 219, 19) +
    path(black, 'M115 215H145V220H115Z'),
}
function forest(width: number, y: number, ink: string) {
  return many(Math.ceil(width / 20) + 1, (i) =>
    group(
      `translate(${i * 20} ${y + ((i * 37) % 65)})`,
      path(ink, 'M-22 94L-11 55-18 60 0 0 18 60 11 55 26 94V200H-22Z'),
    ),
  )
}
function portrait(id: RoleId) {
  return (
    path(roles[id][3], 'M0 0H260V300H0Z') +
    circle('#ffe8a02a', 130, 133, 119) +
    circle(gold, 130, 133, 103) +
    forest(260, 123, '#102f3b88') +
    portraits[id] +
    mirror(
      260,
      star(31, 35, 0.9) +
        star(15, 82, 0.55) +
        star(228, 265, 0.8) +
        path(gold, 'M6 67V7H66L63 10H10V68ZM7 234V293H53V290H10V234Z'),
    ) +
    '<path d="M13 18H247V282H13Z" stroke="#ffe6ad" stroke-opacity=".6" stroke-dasharray="1 5" fill="none"/>'
  )
}
const teams: Record<Team, RoleId> = { village: 'villager', wolves: 'werewolf', fox: 'fox', jester: 'jester' }
function celebration(team: Team) {
  const id = teams[team]
  const sky = roles[id][3]
  const figure =
    team === 'village'
      ? many(5, (i) =>
          group(`translate(${246 + i * 79} ${65 + (i % 2) * 17}) scale(.95)`, faces[[0, 4, 3, 7, 9][i]]),
        )
      : group('translate(346 0) scale(.8)', portraits[id])
  return (
    path(sky, 'M0 0H900V250H0Z') +
    circle('#ffda7529', 450, 170, 196) +
    circle(gold, 450, 161, 145) +
    many(24, (i) =>
      group('translate(450 162) rotate(' + 15 * i + ')', path('#fff1ba38', 'M-4-141L-14-510H17L6-143Z')),
    ) +
    forest(900, 94, '#16394499') +
    forest(900, 136, black) +
    mirror(
      900,
      many(3, (i) =>
        group(
          `translate(${60 + i * 74} ${(i % 2) * 31 + 100})`,
          path(cream, 'M0 90V20L33-9 66 20V90Z') +
            path(red, 'M-9 23L33-20 73 23Z') +
            path(black, 'M24 43H42V89H24Z'),
        ),
      ),
    ) +
    figure +
    many(30, (i) => star((i * 133 + 31) % 900, (i * 47 + 8) % 160, 0.44 + (i % 4) * 0.27)) +
    mirror(900, path(teal, 'M0 150Q179 140 433 250H0Z') + path(black, 'M0 170Q172 161 446 250H0Z'))
  )
}
const symbol = (id: string, body: string, size = '100 100') =>
  `<symbol id="${id}" viewBox="0 0 ${size}">${body}</symbol>`
const reverse =
  star(50, 50, 4) +
  circle(black, 50, 50, 27) +
  circle(gold, 50, 50, 19) +
  circle(black, 58, 44, 17) +
  star(62, 41, 0.75) +
  '<circle cx="50" cy="50" r="46" stroke="#ffda84" stroke-dasharray="1 3" fill="none"/>'
export const woodcuts = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" class="plates" aria-hidden="true"><defs>${
  faces.map((face, i) => symbol('face-' + i, face)).join('') +
  symbol('ghost', ghost) +
  symbol('reverse', reverse) +
  ROLE_IDS.map(
    (id) =>
      symbol('portrait-' + id, portrait(id), '260 300') +
      symbol(
        'mark-' + id,
        circle(roles[id][3], 50, 50, 50) +
          `<g fill="${cream}" transform="translate(7 7) scale(.86)">${roles[id][5]}</g>`,
      ),
  ).join('') +
  (Object.keys(teams) as Team[]).map((team) => symbol('win-' + team, celebration(team), '900 250')).join('')
}</defs></svg>`
