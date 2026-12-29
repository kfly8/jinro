// All coordinates are in the same print plate. Only the inks change between scenes.
const repeat = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join('')
const pine = (x: number, y: number, h: number) =>
  `<use href="#fir" transform="translate(${x} ${y}) scale(${h / 100})"/>`
function ridge(y: number, amplitude: number, ink: string, offset: number) {
  const top = (x: number) => Math.round(y + Math.sin(x / 132 + offset) * amplitude + Math.sin(x / 49) * 9)
  return `<g fill="var(--${ink})"><path d="M0 650${repeat(73, (i) => 'L' + i * 20 + ' ' + top(i * 20))}V650Z"/>${repeat(85, (i) => pine(i * 17, top(i * 17) + 15, 25 + ((i * 31) % 51)))}</g>`
}
function house(x: number, y: number, s: number, red = false) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
 <path fill="var(--wall)" d="M0 0v-52l30-38 30 37v53Z"/><path fill="var(--shade)" d="M60 0v-53h59v53Z"/>
 <path fill="var(--roof)" d="M85-74v-32h11v32M-9-46l38-54 41 54H57L30-85 2-46Z"/>
 <path fill="${red ? '#ad5239' : 'var(--roof)'}" d="M29-100h60l40 54H68Z"/>
 <path fill="none" stroke="#fff2be" opacity=".35" stroke-width="2" d="M-8-49l37-51h61M41-94l31 42m-12-43 31 42m-12-42 31 42"/>
 <path fill="var(--roof)" d="M23 0v-23q7-10 14 0V0"/>
 <g fill="var(--light)"><circle cx="30" cy="-54" r="6"/><path d="M6-33h11v15H6zm37 0h10v15H43zm30 0h11v15H73zm26 0h11v15H99z"/></g>
 </g>`
}
// Mirrored copies on both sides fill a window that is wider than the plate.
const spread = (id: string, body: string) =>
  `<g id="land-${id}">${body}</g><use href="#land-${id}" transform="scale(-1 1)"/><use href="#land-${id}" transform="translate(2880) scale(-1 1)"/>`
export const landscape = `<svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
<defs>
<path id="fir" d="M0-100L-13-64-7-67-21-42-12-45-29-15-4-20-3 2H3L4-19 29-15 13-43 22-41 7-68 14-63Z"/>
<path id="spark" d="M0-10Q1-1 7 0 1 1 0 10-1 1-7 0-1-1 0-10"/>
</defs>
<g class="stars" fill="#ffe6a1">${spread('stars', `${repeat(60, (i) => `<circle cx="${(i * 389) % 1440}" cy="${-((i * i * 37) % 520)}" r="${1 + (i % 3) * 0.65}"/>`)}${repeat(85, (i) => `<circle cx="${(i * 413) % 1440}" cy="${(i * i * 43) % 346}" r="${1 + (i % 3) * 0.65}"/>`)}${repeat(14, (i) => `<use href="#spark" x="${(i * 307) % 1440}" y="${40 + ((i * 113) % 265)}"/>`)}`)}</g>
<g class="orb" fill="var(--sun)"><circle cx="535" cy="235" r="158" opacity=".07"/><circle cx="535" cy="235" r="130" opacity=".13"/><circle cx="535" cy="235" r="109"/>
<path fill="#cd8945" opacity=".17" d="M446 176q-39 118 114 164-65 17-112-42-43-58-2-122"/></g>
<g fill="var(--sun)" opacity=".53"><path d="M252 247q32-8 78-8 31-34 76-5 17-7 31 4l70 9zm335-57 94-10q30-34 59-15 47-61 114 2 36-6 49 8l136 15Z"/><path d="M558 279l134-8q33-34 81-6l95 14Z"/></g>
${spread('far', `<path fill="var(--far)" d="M0 259l184 56 119-68 130 108 84-38 56 26 166-116 132 90 161-85 164 52 176-95 68 25V640H0Z"/>`)}
<path fill="var(--sun)" opacity=".35" d="M668 277l71-50 78 54-74-26-26 16 7-12Z"/>
${spread('mid', ridge(392, 44, 'mid', 0.45))}
${spread('wood', ridge(461, 34, 'hill', 2))}
<g fill="var(--roof)"><path d="M719 463V334l-12 4 37-111 37 111-12-4v129Z"/><path d="M742 245v-47l46 10-42 9v28Z" fill="#c95e39"/></g>
<path fill="var(--wall)" d="M721 450V333l23-19 23 19v117Z"/><circle cx="744" cy="350" r="12" fill="var(--light)"/><path d="M744 341v9l7 4" fill="none" stroke="var(--roof)" stroke-width="3"/>
${house(631, 450, 0.69)}${house(791, 443, 0.89, true)}${house(900, 443, 0.55)}
${spread('hill', `<path fill="var(--hill)" d="M0 530Q849 352 1440 491V640H0Z"/>`)}
${house(539, 501, 0.82, true)}${house(664, 503, 1.13, true)}${house(830, 493, 0.78)}${house(962, 506, 1.3, true)}
<g fill="none" stroke="var(--sun)" stroke-linecap="round" opacity=".34">
<path stroke-width="6" d="M614 405c-4-26 45-17 26-49m241-24c6-24 52-10 52-39"/>
<path stroke-width="3" d="M769 380q-7-10 21-18t13-24m91 68q1-10 28-18"/>
</g>
${spread('near', `<path fill="var(--near)" d="M0 592Q541 461 841 508T1440 442V640H0Z"/>`)}
<path fill="var(--mid)" d="M716 495q-120 32 54 56t-118 89h239q109-54-84-82T716 495"/>
${spread('pines', `<g fill="var(--near)">${[80, 171, 221, 313, 522, 637, 944, 1030, 1134, 1245, 1382].map((x, i) => pine(x, 531, 128 + ((i * 41) % 150))).join('')}</g>`)}
<g fill="var(--front)">
${spread(
  'front',
  `<path d="M0 316L254 437 357 408 469 420 502 436 477 461 499 484 545 497 571 535 750 640H0ZM1440 320L1162 468 1077 565 876 640H1440Z"/>
${[0, 80, 175, 271, 1092, 1167, 1279, 1390, 1440].map((x, i) => pine(x, 603, 260 + ((i * 83) % 264))).join('')}
${repeat(24, (i) => pine(i * 67, 694, 80 + ((i * 29) % 100)))}`,
)}
<g class="howl">
<path d="M334 344Q350 324 377 327L397 315 392 314 412 301 408 294 419 294 402 278 424 283 418 271 437 278 446 274 467 252 474 258 463 276 471 270 465 286 451 299 453 314 463 334 455 330 459 350 451 345 444 367 440 362 444 404 456 410 457 420 427 418 421 368 405 364Q386 356 373 365L354 391 357 404 368 408 368 416 342 417 337 389 345 370 340 361Q333 390 305 395L310 387Q291 400 272 387Q292 382 300 365Q310 342 334 344Z"/>
<path d="M405 355L430 356 416 400 425 408 423 415H399L396 406ZM361 359L382 361 378 389 385 404 397 414 372 411 362 391Z"/>
<path d="M432 288l8-2-5 6Z" fill="#ffda84"/><path fill="var(--near)" d="M446 305L433 333 431 323 417 342 426 313Z"/>
</g>
</g>
<g fill="none" stroke="var(--mid)" stroke-width="2.4" stroke-linecap="round" opacity=".8">
<path d="M278 498l70 8m-19 7 47 3m-4-75 67 8m-26 5 21 3m628 97 77-20m-45 29 80-22m-59 29 33-10M409 560l66 17m-45-5 19 6M92 481l74 14m-58-1 39 7"/>
</g><g fill="#ffcc71">${repeat(26, (i) => `<use href="#spark" transform="translate(${(i * 173) % 1440} ${475 + ((i * i * 61) % 164)}) scale(.54)"/>`)}</g>
</svg>`

export const logo = `<svg viewBox="0 0 340 175" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
<path d="M14 82Q36 81 38 57Q40 81 62 82Q40 83 38 107Q36 83 14 82M282 82Q304 81 306 57Q308 81 330 82Q308 83 306 107Q304 83 282 82" fill="#fac46e"/>
<path d="M54 119Q102 91 103 13L128 19 121 26Q118 75 54 119M119 34Q131 83 176 101L154 120Q122 96 115 47Z"/>
<path d="M166 27Q202 42 204 85Q205 121 183 125L169 104 187 109Q199 61 166 27"/><path d="M162 68Q184 46 193 13L210 25Q192 56 162 68M163 102L192 60 198 74Q187 92 163 102"/><path d="M229 8L246 16 241 33 232 34Z"/><path fill-rule="evenodd" d="M210 27L224 33 254 30 262 24 276 34 270 39 270 79 256 81 255 76 226 78 226 102 246 96 211 125ZM225 40V52L255 50V38ZM225 59V70L255 68V57Z"/><path d="M233 74Q248 111 274 124L287 108Q252 103 233 74"/><path d="M249 97L269 76 281 88Z"/>
<g fill="#fac46e"><path d="M49 153h55l-9-3v6Zm242 0h-55l9-3v6Z"/><text x="172" y="160" text-anchor="middle" font-size="19" font-weight="bold" letter-spacing="5">霧と鐘の村</text></g></svg>`
