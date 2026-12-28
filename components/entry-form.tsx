'use client'

import { createSignal, onMount } from '@barefootjs/client'
import { NAME_MAX, PASSPHRASE_MAX, PASSPHRASE_MIN } from '../shared/protocol'
import { joinRoom, suggest } from '../client/entry'

export function EntryForm() {
  const [creating, setCreating] = createSignal(true)
  const [busy, setBusy] = createSignal(false)
  const [phrase, setPhrase] = createSignal('')
  const [proposal, setProposal] = createSignal('')
  const [name, setName] = createSignal('')
  const refresh = async () => {
    const old = phrase()
    const value = await suggest()
    if (value && creating() && old === phrase()) {
      setProposal(value)
      setPhrase(value)
    }
  }
  const choose = (mode: boolean) => {
    setCreating(mode)
    if (!mode && phrase() === proposal()) setPhrase('')
    if (mode && !phrase()) {
      if (proposal()) setPhrase(proposal())
      else void refresh()
    }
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
    await joinRoom(creating(), phrase().trim(), name().trim())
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
          <input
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
      <button className="primary" type="submit" disabled={busy()}>
        {creating() ? '部屋をつくる　→' : '部屋に入る　→'}
      </button>
      <p className="note">名前と会話をAIに送ることがあります。本名は使わないでね。</p>
    </form>
  )
}
