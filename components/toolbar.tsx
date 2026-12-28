'use client'
import { createSignal, createEffect, onMount } from '@barefootjs/client'
import { reading } from '../client/storage'
import { openDialog } from '@/components/dialogs'
export function Toolbar() {
  const [ruby, setRuby] = createSignal(true)
  onMount(() => setRuby(reading()))
  createEffect(() => {
    document.documentElement.classList.toggle('plain', !ruby())
  })
  return (
    <nav aria-label="おたすけ">
      <button aria-pressed={ruby()} onClick={() => setRuby(reading(!ruby()))}>
        ふりがな<span>{ruby() ? '入' : '切'}</span>
      </button>
      <button onClick={() => openDialog('guide')}>遊び方</button>
    </nav>
  )
}
