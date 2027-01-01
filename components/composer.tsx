'use client'
import { createSignal, createMemo, createEffect } from '@barefootjs/client'
import { CHAT_MAX, type RoomView } from '../shared/protocol'
import { chatText, channels, type Controls } from '@/components/presentation'
import { openDialog, closeDialog } from '@/components/dialogs'
import { Avatar } from './avatar'
import { KanaPad } from './kana-pad'
import { candidates, type Key } from '../client/kana'

export function Composer(props: Controls & { kana: boolean }) {
  const [text, setText] = createSignal('')
  const [keys, setKeys] = createSignal<Key[]>([])
  const [expanded, setExpanded] = createSignal(false)
  const [standard, setStandard] = createSignal(false)
  const pad = createMemo(() => props.kana && !standard())
  const [phrase, setPhrase] = createSignal('')
  const [channel, setChannel] = createSignal<RoomView['chat'][number]>('public' as RoomView['chat'][number])
  const available = createMemo(() => props.view?.chat ?? [])
  const scope = createMemo(() => available().join(','))
  const people = createMemo(
    () => props.view?.players.filter((p) => p.id !== props.view?.you.id && p.alive) ?? [],
  )
  const opened = createMemo(() => pad() && expanded() && available().length > 0)
  const options = createMemo(() => {
    if (!pad() || (!expanded() && !keys().length)) return []
    const v = props.view
    const recent = v?.log
      .filter((line) => line.channel === channel() && line.kind === 'chat')
      .slice(-4)
      .map((line) => (v.players.find((p) => p.id === line.from)?.name ?? '') + ' ' + line.text)
    return candidates(keys(), {
      living: people().map((p) => p.name),
      dead: v?.players.filter((p) => !p.alive && p.id !== v.you.id).map((p) => p.name),
      recent,
      draft: text(),
      wolves: channel() === 'wolves',
    })
  })
  const best = createMemo(() => (keys().length ? (options()[0] ?? '') : ''))
  const pending = createMemo(() =>
    keys()
      .map((k) => k.kana ?? k.row)
      .join(''),
  )
  const unmatched = createMemo(() => !!pending() && !best())
  const resetPad = () => {
    setExpanded(false)
    setStandard(false)
    setKeys([])
  }
  createEffect(() => {
    if (!props.kana) resetPad()
  })
  createEffect(() => {
    if (!opened()) return
    text()
    pending()
    queueMicrotask(() => {
      const field = document.getElementById('kana-field')
      if (field) field.scrollTop = field.scrollHeight
      const list = document.getElementById('kana-list')
      if (list) list.scrollLeft = 0
    })
  })
  const take = (word: string) => {
    if (text().length + word.length > CHAT_MAX) return
    setText(text() + word)
    setKeys([])
  }
  const press = (key: Key) => {
    if (key.kana && /[、。？！]/.test(key.kana)) {
      if (!unmatched()) take(best() + key.kana)
      return
    }
    if (keys().length < 30 && text().length < CHAT_MAX) setKeys([...keys(), key])
  }
  const remove = () => {
    if (keys().length) setKeys(keys().slice(0, -1))
    else setText([...text()].slice(0, -1).join(''))
  }
  const useStandard = () => {
    take(best())
    setExpanded(false)
    setStandard(true)
    document.getElementById('draft')?.focus()
  }
  createEffect(() => {
    const first = scope().split(',')[0]
    resetPad()
    setText('')
    closeDialog('ask')
    if (first) setChannel(first as RoomView['chat'][number])
  })
  const fill = (s: string) => {
    closeDialog('ask')
    resetPad()
    setText(s)
    if (props.kana) return
    document.getElementById('draft')?.focus()
  }
  const ask = (s: string) => {
    setPhrase(s)
    openDialog('ask')
  }
  const submit = () => {
    if (unmatched()) return
    const value = chatText(text() + best())
    if (!value || !available().includes(channel())) return
    props.send({ type: 'chat', channel: channel(), text: value })
    setText('')
    setKeys([])
    setStandard(false)
    if (props.kana) return
    document.getElementById('draft')?.focus()
  }
  return (
    <section className="composer" hidden={!available().length}>
      <div className="compose">
        <div className="chips">
          <button type="button" onClick={() => ask('があやしい')}>
            〇〇があやしい
          </button>
          <button type="button" onClick={() => ask('を信じる')}>
            〇〇を信じる
          </button>
          <button type="button" onClick={() => fill('どう思う？')}>
            どう思う？
          </button>
        </div>
        <div className="line">
          {available().length > 1 && (
            <select
              aria-label="話す場所"
              value={channel()}
              onChange={(e) => setChannel(e.target.value as RoomView['chat'][number])}
            >
              {available().map((c) => (
                <option key={c} value={c}>
                  {channels[c]}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            hidden={!pad()}
            id="kana-field"
            aria-label="メッセージ"
            aria-expanded={opened()}
            onClick={() => setExpanded(true)}
          >
            {text()}
            <u>{best()}</u>
            <em>{unmatched() ? pending() : ''}</em>
            <i hidden={!opened()}></i>
            <em>{!text() && !pending() ? channels[channel()] + 'に話す' : ''}</em>
          </button>
          <button type="button" hidden={!opened()} aria-label="1文字消す" onClick={remove}>
            <svg
              className="kana-delete"
              viewBox="0 0 26 20"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M8 2h15a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8l-7-8zM12 7l6 6M18 7l-6 6" />
            </svg>
          </button>
          <textarea
            hidden={pad()}
            onBlur={() => {
              if (!text()) setStandard(false)
            }}
            rows={1}
            id="draft"
            aria-label="メッセージ"
            placeholder={channels[channel()] + 'に話す'}
            maxlength={CHAT_MAX}
            value={text()}
            onInput={(e) => setText(e.target.value)}
          />
          <button
            type="button"
            disabled={pad() && (unmatched() || (!text() && !best()))}
            onClick={submit}
            className="accent"
          >
            送る
          </button>
        </div>
        <KanaPad
          open={opened()}
          choices={options()}
          pending={!!pending()}
          press={press}
          take={take}
          standard={useStandard}
          close={() => setExpanded(false)}
        />
      </div>
      <dialog id="ask" aria-label="だれのこと？">
        <form method="dialog" className="row">
          <h2>だれのこと？</h2>
          <button>閉じる</button>
        </form>
        <div className="choices">
          {people().map((p) => (
            <button key={p.id} onClick={() => fill(p.name + phrase())}>
              <Avatar person={p} />
            </button>
          ))}
        </div>
      </dialog>
    </section>
  )
}
