import type { ClientMessage } from '../shared/protocol'
export type Send = (msg: ClientMessage) => void
export type Child = Node | string
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]) {
  const node = document.createElement(tag)
  node.className = cls
  append(node, ...children)
  return node
}
export function get(id: string) {
  return document.getElementById(id)!
}
export function button(label: Child, action: () => void, cls = '') {
  const b = el('button', cls, label)
  b.type = 'button'
  b.onclick = action
  return b
}
export function select(label: string, items: [string, string][], value?: string) {
  const s = el('select')
  s.setAttribute('aria-label', label)
  for (const [id, text] of items) s.add(new Option(text, id))
  if (value !== undefined) s.value = value
  return s
}
export function ruby(word: string, kana: string) {
  return el('ruby', '', word, el('rt', '', kana))
}
export function modal(title: string, ...children: Child[]) {
  const d = el(
    'dialog',
    '',
    el(
      'div',
      'row',
      el('h2', '', title),
      button('閉じる', () => d.close()),
    ),
    ...children,
  )
  d.setAttribute('aria-label', title)
  d.onclose = () => d.remove()
  append(document.body, d)
  d.showModal()
  return d
}
export function error(message: string) {
  const box = get('error')
  box.replaceChildren(
    message,
    button('閉じる', () => box.replaceChildren()),
  )
}
// Workers' HTMLRewriter Element shadows the browser's append overload.
export function append(node: Node, ...children: Child[]) {
  for (const child of children)
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child)
}

const readings: Record<string, string> = {
  決選投票: 'けっせんとうひょう',
  投票: 'とうひょう',
  追放: 'ついほう',
  人狼: 'じんろう',
  妖狐: 'ようこ',
  役: 'やく',
  準備: 'じゅんび',
  占: 'うらな',
  守: 'まも',
  確認: 'かくにん',
  結果: 'けっか',
  選: 'えら',
  村: 'むら',
  合言葉: 'あいことば',
}
// Apply only to authored copy. User text is never transformed.
export function annotate(text: string) {
  const parts = text.split(new RegExp('(' + Object.keys(readings).join('|') + ')', 'g'))
  return el('span', '', ...parts.map((s) => (readings[s] ? ruby(s, readings[s]) : s)))
}
