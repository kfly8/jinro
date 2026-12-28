import type { JoinRequest, JoinResponse, ApiError } from '../shared/protocol'

import { key } from './connection'

export async function suggest() {
  try {
    const res = await fetch('/api/passphrase')
    if (!res.ok) throw Error()
    return ((await res.json()) as { passphrase: string }).passphrase
  } catch {
    return ''
  }
}

export async function joinRoom(creating: boolean, passphrase: string, name: string) {
  try {
    const prior: JoinResponse | null = creating
      ? null
      : JSON.parse(localStorage.getItem(key(passphrase)) || 'null')
    async function submit(body: JoinRequest) {
      const res = await fetch(creating ? '/api/rooms' : '/api/rooms/join', {
        method: 'POST',
        // Keep Origin on same-origin POSTs despite the page's no-referrer policy.
        referrerPolicy: 'strict-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return (await res.json()) as JoinResponse | ApiError
    }
    let result = await submit({ passphrase, name, token: prior?.token })
    if (prior?.token !== undefined && 'error' in result && result.error === 'forbidden') {
      result = await submit({ passphrase, name })
    }
    if ('message' in result) {
      return result.message
    }
    const id = key(result.passphrase)
    localStorage.setItem(id, JSON.stringify({ ...result, name }))
    sessionStorage.setItem('jinro:current', id)
    location.assign('/r')
    return ''
  } catch {
    return '入れませんでした。通信とブラウザの保存設定を確認してね。'
  }
}
