'use client'
import { createSignal, createMemo, createEffect } from '@barefootjs/client'
import { CHAT_MAX, type RoomView } from '../shared/protocol'
import { chatText, channels, type Controls } from '@/components/presentation'
import { openDialog, closeDialog } from '@/components/dialogs'
import { Avatar } from './avatar'
export function Composer(props: Controls) {
  const [text, setText] = createSignal('')
  const [phrase, setPhrase] = createSignal('')
  const [channel, setChannel] = createSignal<RoomView['chat'][number]>('public' as RoomView['chat'][number])
  const available = createMemo(() => props.view?.chat ?? [])
  const scope = createMemo(() => available().join(','))
  const people = createMemo(
    () => props.view?.players.filter((p) => p.id !== props.view?.you.id && p.alive) ?? [],
  )
  createEffect(() => {
    const first = scope().split(',')[0]
    setText('')
    closeDialog('ask')
    if (first) setChannel(first as RoomView['chat'][number])
  })
  const fill = (s: string) => {
    closeDialog('ask')
    setText(s)
    document.getElementById('draft')?.focus()
  }
  const ask = (s: string) => {
    setPhrase(s)
    openDialog('ask')
  }
  const submit = () => {
    const value = chatText(text())
    if (!value || !available().includes(channel())) return
    props.send({ type: 'chat', channel: channel(), text: value })
    setText('')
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
          <textarea
            rows={1}
            id="draft"
            aria-label="メッセージ"
            placeholder={channels[channel()] + 'に話す'}
            maxlength={CHAT_MAX}
            value={text()}
            onInput={(e) => setText(e.target.value)}
          />
          <button type="button" onClick={submit} className="accent">
            送る
          </button>
        </div>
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
