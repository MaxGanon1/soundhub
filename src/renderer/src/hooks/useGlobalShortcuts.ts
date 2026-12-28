import { useEffect } from 'react'
import { usePlayer } from '@renderer/store/player'
import { useTheme } from '@renderer/store/theme'
import { useUI } from '@renderer/store/ui'

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      const ctrl = e.ctrlKey || e.metaKey
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)

      if ((ctrl && e.key.toLowerCase() === 'f') || (!typing && e.key === '/')) {
        e.preventDefault()
        document.getElementById('global-search')?.focus()
        return
      }
      if (e.key === 'Escape') {
        useTheme.getState().togglePanel(false)
        useUI.getState().closeMenu()
        useUI.getState().toggleFullscreen(false)
        if (typing) el?.blur()
        return
      }
      if (typing) return

      const p = usePlayer.getState()
      if (e.code === 'Space') {
        e.preventDefault()
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        p.toggle()
      } else if (ctrl && e.key === 'ArrowRight') p.next()
      else if (ctrl && e.key === 'ArrowLeft') p.prev()
      else if (ctrl && e.key === 'ArrowUp') {
        e.preventDefault()
        p.setVolume(p.volume + 0.05)
      } else if (ctrl && e.key === 'ArrowDown') {
        e.preventDefault()
        p.setVolume(p.volume - 0.05)
      } else if (e.altKey && e.key === 'ArrowLeft') useUI.getState().back()
      else if (e.altKey && e.key === 'ArrowRight') useUI.getState().forward()
      else if (e.key.toLowerCase() === 'm' && !ctrl) p.toggleMute()
    }
    const onMouse = (e: MouseEvent): void => {
      if (e.button === 3) useUI.getState().back()
      if (e.button === 4) useUI.getState().forward()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [])
}
