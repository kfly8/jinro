'use client'
import { createSignal, createEffect, onMount, onCleanup } from '@barefootjs/client'
import type { RoomView } from '../shared/protocol'
import { createAudio, soundEnabled } from '../client/audio'
import { reading, soundChoice } from '../client/storage'
import { openDialog } from '@/components/dialogs'
export function Toolbar(props: { view?: RoomView | null }) {
  const [ruby, setRuby] = createSignal(true)
  const [sound, setSound] = createSignal(false)
  // Only the top page has no `view`, not even null.
  const audio = createAudio(props.view === undefined ? 'village' : null)
  let choice: boolean | undefined
  const update = () => {
    const enabled = soundEnabled(choice, props.view)
    setSound(enabled)
    audio.update(props.view ?? null, enabled)
  }
  onMount(() => {
    setRuby(reading())
    choice = soundChoice()
    audio.mount()
    update()
  })
  onCleanup(() => audio.dispose())
  createEffect(() => update())
  const toggle = () => {
    choice = soundChoice(!sound())
    update()
  }
  createEffect(() => {
    document.documentElement.classList.toggle('plain', !ruby())
  })
  return (
    <nav aria-label="おたすけ">
      <button aria-pressed={ruby()} onClick={() => setRuby(reading(!ruby()))}>
        ふりがな<span>{ruby() ? '入' : '切'}</span>
      </button>
      <button aria-pressed={sound()} onClick={() => toggle()}>
        音<span>{sound() ? '入' : '切'}</span>
      </button>
      <button onClick={() => openDialog('guide')}>遊び方</button>
      {props.view && (
        <button className="more" aria-label="メニュー" onClick={() => openDialog('menu')}>
          ⋯
        </button>
      )}
    </nav>
  )
}
