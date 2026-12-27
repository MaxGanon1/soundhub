import { ArrowUpDown, CheckCheck, GripVertical, ListChecks, ListPlus, MinusCircle, Plus, Search, Trash2, X } from 'lucide-react-native'
import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Dimensions, Modal, PanResponder, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { hapticLight } from '../lib/haptics'
import { findRepeats, searchTracks, type SortMode, sortTracks } from '../lib/trackTools'
import { useLibrary } from '../store/library'
import { showSnack } from '../store/snack'
import { useColors, useTheme } from '../store/theme'
import type { Track } from '../types'
import { Cover } from './Cover'

export interface ListState {
  shown: Track[]
  /** Songs being picked, by id; null when not picking */
  picked: Set<string> | null
  pick: (id: string) => void
  tools: JSX.Element
  bar: JSX.Element | null
}

/** Search, sorting, repeats and picking several songs for likes and playlists. */
export function useListTools(id: string, tracks: Track[], kind: 'liked' | 'playlist' | 'other'): ListState {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortMode>('default')
  const [sorting, setSorting] = useState(false)
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [repeatsOnly, setRepeatsOnly] = useState(false)
  const [adding, setAdding] = useState(false)

  const reset = (): void => {
    setPicked(null)
    setRepeatsOnly(false)
    setAdding(false)
  }
  useEffect(() => {
    setQuery('')
    setSort('default')
    setSorting(false)
    reset()
  }, [id])

  const repeats = useMemo(() => (kind === 'other' ? [] : findRepeats(tracks)), [tracks, kind])
  const extra = repeats.reduce((n, g) => n + g.length - 1, 0)
  const shown = useMemo(() => (repeatsOnly ? repeats.flat() : sortTracks(searchTracks(tracks, query), sort)), [tracks, query, sort, repeats, repeatsOnly])

  const pick = (tid: string): void => {
    const next = new Set(picked)
    if (!next.delete(tid)) next.add(tid)
    if (!picked) hapticLight()
    setPicked(next)
  }

  const chosen = picked ? shown.filter((t) => picked.has(t.id)) : []
  const remove = (): void => {
    const ids = chosen.map((t) => t.id)
    if (kind === 'liked') useLibrary.getState().unlike(ids)
    else useLibrary.getState().removeFromPlaylist(id, ids)
    reset()
  }

  const sorts: [SortMode, string][] = [
    ['default', kind === 'liked' ? (ru ? 'Сначала новые' : 'Newest first') : ru ? 'По порядку' : 'Own order'],
    ['reverse', kind === 'liked' ? (ru ? 'Сначала старые' : 'Oldest first') : ru ? 'С конца' : 'From the end'],
    ['title', ru ? 'По названию' : 'By title'],
    ['artist', ru ? 'По артисту' : 'By artist']
  ]
  const pill = (key: string, label: string, on: boolean, onPress: () => void): JSX.Element => (
    <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[styles.pill, { backgroundColor: on ? c.fg : c.surface2 }]}>
      <Text style={{ color: on ? c.bg : c.fg, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )

  const tools = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={[styles.search, { backgroundColor: c.surface2 }]}>
          <Search size={16} color={c.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            placeholder={ru ? 'Поиск в этом списке' : 'Search this list'}
            placeholderTextColor={c.muted}
            style={{ flex: 1, color: c.fg, fontSize: 15, paddingVertical: 0 }}
          />
          {query ? (
            <TouchableOpacity accessibilityLabel={ru ? 'Очистить' : 'Clear'} hitSlop={12} onPress={() => setQuery('')}>
              <X size={16} color={c.muted} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity accessibilityLabel={ru ? 'Сортировка' : 'Sort'} onPress={() => setSorting((v) => !v)} style={[styles.square, { backgroundColor: c.surface2 }]}>
          <ArrowUpDown size={18} color={sort === 'default' ? c.fg : c.accent} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel={ru ? 'Выбрать несколько' : 'Select several'} onPress={() => (picked ? reset() : setPicked(new Set()))} style={[styles.square, { backgroundColor: c.surface2 }]}>
          <ListChecks size={18} color={picked ? c.accent : c.fg} />
        </TouchableOpacity>
      </View>
      {sorting && (
        <View style={styles.pills}>
          {sorts.map(([mode, label]) => pill(mode, label, sort === mode, () => setSort(mode)))}
        </View>
      )}
      {extra > 0 && !picked && (
        <View style={styles.pills}>
          {pill('repeats', ru ? `Убрать повторы: ${extra}` : `Clean up repeats: ${extra}`, false, () => {
            setRepeatsOnly(true)
            setPicked(new Set(repeats.flatMap((g) => g.slice(1).map((t) => t.id))))
          })}
        </View>
      )}
      {repeatsOnly && (
        <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
          {ru ? 'Одинаковые песни стоят рядом. Лишние копии отмечены, сними отметку, если нужны обе.' : 'The same songs are next to each other. Extra copies are ticked; untick one to keep both.'}
        </Text>
      )}
    </View>
  )

  const all = shown.length > 0 && chosen.length === shown.length
  const bar = picked ? (
    <View style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.surface2 }]}>
      <TouchableOpacity accessibilityLabel={ru ? 'Отмена' : 'Cancel'} onPress={reset} style={styles.barBtn}>
        <X size={22} color={c.fg} />
      </TouchableOpacity>
      <Text style={{ flex: 1, color: c.fg, fontSize: 15, fontWeight: '700' }}>{ru ? `Выбрано: ${chosen.length}` : `Selected: ${chosen.length}`}</Text>
      {!repeatsOnly && (
        <TouchableOpacity accessibilityLabel={all ? (ru ? 'Снять все' : 'Clear') : ru ? 'Выбрать все' : 'Select all'} onPress={() => setPicked(all ? new Set() : new Set(shown.map((t) => t.id)))} style={styles.barBtn}>
          <CheckCheck size={22} color={all ? c.accent : c.fg} />
        </TouchableOpacity>
      )}
      <TouchableOpacity accessibilityLabel={ru ? 'В плейлист' : 'Add to playlist'} disabled={!chosen.length} onPress={() => setAdding(true)} style={[styles.barBtn, !chosen.length && { opacity: 0.35 }]}>
        <ListPlus size={23} color={c.fg} />
      </TouchableOpacity>
      {kind !== 'other' && (
        <TouchableOpacity accessibilityLabel={ru ? 'Удалить' : 'Remove'} disabled={!chosen.length} onPress={remove} style={[styles.barBtn, !chosen.length && { opacity: 0.35 }]}>
          <Trash2 size={21} color="#ff5a5a" />
        </TouchableOpacity>
      )}
      {adding && <PlaylistPicker tracks={chosen} except={id} onClose={() => setAdding(false)} onDone={reset} />}
    </View>
  ) : null

  return { shown, picked, pick, tools, bar }
}

function PlaylistPicker({ tracks, except, onClose, onDone }: { tracks: Track[]; except: string; onClose: () => void; onDone: () => void }): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const insets = useSafeAreaInsets()
  const playlists = useLibrary((s) => s.playlists)
  const [name, setName] = useState('')

  const add = (plId: string, plName: string): void => {
    const n = useLibrary.getState().addManyToPlaylist(plId, tracks)
    onDone()
    showSnack(ru ? `Добавлено в «${plName}»: ${n}` : `Added to ${plName}: ${n}`)
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <TouchableOpacity activeOpacity={1} style={{ backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: insets.bottom + 16 }}>
          <Text style={{ color: c.fg, fontSize: 18, fontWeight: '800', marginBottom: 12 }}>{ru ? 'Добавить в плейлист' : 'Add to playlist'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={ru ? 'Новый плейлист' : 'New playlist'}
              placeholderTextColor={c.muted}
              style={{ flex: 1, height: 44, borderRadius: 10, paddingHorizontal: 14, fontSize: 15, color: c.fg, backgroundColor: c.surface2 }}
            />
            <TouchableOpacity
              accessibilityLabel={ru ? 'Создать' : 'Create'}
              onPress={() => {
                const title = name.trim() || (ru ? 'Новый плейлист' : 'New playlist')
                add(useLibrary.getState().createPlaylist(title), title)
              }}
              style={[styles.square, { width: 44, height: 44, backgroundColor: c.accent }]}
            >
              <Plus size={20} color={c.onAccent} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
            {playlists.filter((p) => p.id !== except).map((p) => (
              <TouchableOpacity key={p.id} onPress={() => add(p.id, p.name)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 }}>
                <Cover uri={p.cover} size={44} />
                <Text numberOfLines={1} style={{ flex: 1, color: c.fg, fontSize: 15, fontWeight: '600' }}>{p.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  )
}

const ROW = 60
const EDGE = 170
const SCREEN_H = Dimensions.get('window').height

export interface ScrollHandle {
  /** Current offset of the page */
  y: () => number
  to: (y: number) => void
  lock: (on: boolean) => void
}

const EditRow = memo(function EditRow({
  track,
  index,
  shift,
  dy,
  handlers,
  onRemove
}: {
  track: Track
  index: number
  shift: number
  /** Set for the row under the finger */
  dy: Animated.Value | null
  handlers: { start: (i: number) => void; move: (dy: number, y: number) => void; end: () => void }
  onRemove: (id: string) => void
}): JSX.Element {
  const c = useColors()
  const ru = useTheme((s) => s.lang) === 'ru'
  const at = useRef(index)
  at.current = index
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => handlers.start(at.current),
        onPanResponderMove: (_, g) => handlers.move(g.dy, g.moveY),
        onPanResponderRelease: handlers.end,
        onPanResponderTerminate: handlers.end
      }),
    [handlers]
  )
  return (
    <Animated.View style={[styles.editRow, { transform: [{ translateY: dy ?? shift }] }, dy ? { zIndex: 5, elevation: 5, backgroundColor: c.surface2, borderRadius: 10 } : null]}>
      <TouchableOpacity accessibilityLabel={ru ? `Убрать ${track.title}` : `Remove ${track.title}`} hitSlop={8} onPress={() => onRemove(track.id)}>
        <MinusCircle size={22} color="#ff5a5a" />
      </TouchableOpacity>
      <Cover uri={track.cover} size={44} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: c.fg, fontSize: 15, fontWeight: '600' }}>{track.title}</Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{track.artist}</Text>
      </View>
      <View accessibilityLabel={ru ? 'Перетащить' : 'Drag'} {...pan.panHandlers} style={styles.grip}>
        <GripVertical size={22} color={c.muted} />
      </View>
    </Animated.View>
  )
})

/** Playlist rows that can be removed and dragged to another place. */
export function PlaylistEditor({ id, tracks, scroll }: { id: string; tracks: Track[]; scroll: ScrollHandle }): JSX.Element {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const dy = useRef(new Animated.Value(0)).current
  const live = useRef({ tracks, scroll, from: -1, over: -1, dy: 0, y: 0, scroll0: 0, timer: undefined as ReturnType<typeof setInterval> | undefined })
  live.current.tracks = tracks
  live.current.scroll = scroll

  const handlers = useMemo(() => {
    const place = (): void => {
      const l = live.current
      const total = l.dy + l.scroll.y() - l.scroll0
      dy.setValue(total)
      const over = Math.max(0, Math.min(l.tracks.length - 1, l.from + Math.round(total / ROW)))
      if (over !== l.over) {
        l.over = over
        setDrag({ from: l.from, over })
      }
    }
    return {
      start: (i: number) => {
        const l = live.current
        Object.assign(l, { from: i, over: i, dy: 0, y: SCREEN_H / 2, scroll0: l.scroll.y() })
        dy.setValue(0)
        l.scroll.lock(true)
        setDrag({ from: i, over: i })
        hapticLight()
        // near the top or the bottom of the screen the list moves by itself
        l.timer = setInterval(() => {
          const step = l.y < EDGE ? -12 : l.y > SCREEN_H - EDGE ? 12 : 0
          if (!step) return
          l.scroll.to(Math.max(0, l.scroll.y() + step))
          place()
        }, 16)
      },
      move: (d: number, y: number) => {
        live.current.dy = d
        live.current.y = y
        place()
      },
      end: () => {
        const l = live.current
        clearInterval(l.timer)
        l.scroll.lock(false)
        const a = l.tracks[l.from]
        const b = l.tracks[l.over]
        if (a && b && a !== b) useLibrary.getState().reorderPlaylist(id, a.id, b.id)
        l.from = -1
        setDrag(null)
      }
    }
  }, [dy, id])
  useEffect(() => () => clearInterval(live.current.timer), [])
  const remove = useMemo(() => (tid: string) => useLibrary.getState().removeFromPlaylist(id, [tid]), [id])

  return (
    <View style={{ paddingHorizontal: 16 }}>
      {tracks.map((t, i) => {
        const shift = !drag || i === drag.from ? 0 : i > drag.from && i <= drag.over ? -ROW : i < drag.from && i >= drag.over ? ROW : 0
        return <EditRow key={t.id} track={t} index={i} shift={shift} dy={drag?.from === i ? dy : null} handlers={handlers} onRemove={remove} />
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  search: { flex: 1, height: 42, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12 },
  square: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 58, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderTopWidth: 1, zIndex: 20 },
  barBtn: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  editRow: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 12 },
  grip: { width: 44, height: ROW, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 4 }
})
