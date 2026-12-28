'use client'

import { createSignal, onMount } from '@barefootjs/client'
import { NAME_MAX, PASSPHRASE_MAX, PASSPHRASE_MIN } from '../shared/protocol'
import { openDialog } from '@/components/dialogs'
import { joinRoom, suggest } from '../client/entry'

const missing = '候補を読みこめませんでした。合言葉は部屋をつくるときに決まります。'
export function EntryForm() {
  const [creating, setCreating] = createSignal(true)
  const [busy, setBusy] = createSignal(false)
  const [phrase, setPhrase] = createSignal('')
  const [proposal, setProposal] = createSignal('')
  const [name, setName] = createSignal('')
  const [issue, setIssue] = createSignal('')
  const refresh = async () => {
    const value = await suggest()
    setProposal(value)
    // Leave a message about creating the room alone.
    if (creating() && (!issue() || issue() === missing)) setIssue(value ? '' : missing)
  }
  const choose = (mode: boolean) => {
    setIssue('')
    setCreating(mode)
    if (mode && !proposal()) void refresh()
  }
  const fill = () => {
    const p = new URLSearchParams(location.hash.slice(1)).get('p')
    choose(!p)
    if (p) setPhrase(p)
  }
  onMount(() => {
    window.addEventListener('hashchange', fill)
    fill()
  })
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    setBusy(true)
    setIssue(await joinRoom(creating(), creating() ? proposal() : phrase().trim(), name().trim()))
    setBusy(false)
  }
  return (
    <form className="paper entry" onSubmit={submit}>
      <div className="tabs">
        <button type="button" aria-pressed={creating()} onClick={() => choose(true)}>
          部屋をつくる
        </button>
        <button type="button" aria-pressed={!creating()} onClick={() => choose(false)}>
          合言葉で入る
        </button>
      </div>
      <label>
        ニックネーム
        <input
          required
          maxlength={NAME_MAX}
          placeholder="例）こむぎ"
          value={name()}
          onInput={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        <span>
          <ruby>
            合言葉<rt>あいことば</rt>
          </ruby>
        </span>
        <div className="line">
          <span className="proposal" hidden={!creating()}>{proposal()}</span>
          <input
            hidden={creating()}
            disabled={creating()}
            required
            minlength={PASSPHRASE_MIN}
            maxlength={PASSPHRASE_MAX}
            placeholder="4〜24文字"
            value={phrase()}
            onInput={(e) => setPhrase(e.target.value)}
          />
          <button type="button" hidden={!creating()} onClick={() => refresh()}>
            別の候補
          </button>
        </div>
      </label>
      <p className="issue" role="alert">
        {issue()}
      </p>
      <button className="primary" type="submit" disabled={busy()}>
        {creating() ? '部屋をつくる　→' : '部屋に入る　→'}
      </button>
      <p className="note">
        AIの村人はAIモデルが演じます。名前と会話をAIに送ることがあるので、本名は使わないでね。
        <button type="button" className="link" onClick={() => openDialog('promise')}>
          おやくそく
        </button>
      </p>
    </form>
  )
}
