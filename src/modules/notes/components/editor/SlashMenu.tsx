import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NodeSelection } from '@tiptap/pm/state'
import { listSlashCommands } from '../../editor/extensions'
import { useNoteEditor } from '../../editor/NoteEditorProvider'
import { SLASH_CATEGORY_LABEL, type SlashCommand } from '../../editor/registry'
import { SLASH_LIST_HEIGHT, SLASH_MENU_WIDTH } from '../../constants'
import { noteUiBus } from '../../bus'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/useMediaQuery'

interface GroupedCommands {
  category: SlashCommand['category']
  label: string
  commands: SlashCommand[]
}

export function SlashMenu() {
  const editor = useNoteEditor()
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  /* The caret anchor — the menu is placed from it AFTER measuring the real
     list height, so a short filtered list never flips the wrong way. */
  const [anchor, setAnchor] = useState({ top: 0, bottom: 0, left: 0 })
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const slashPos = useRef<number | null>(null)
  const itemRefs = useRef(new Map<number, HTMLButtonElement>())
  const rootRef = useRef<HTMLDivElement | null>(null)
  const commands = useMemo(() => listSlashCommands(), [])

  // Filter, then group by category preserving registry order.
  const groups = useMemo<GroupedCommands[]>(() => {
    const q = query.trim().toLowerCase()
    const matched = commands.filter((command) => {
      if (!q) return true
      const hay =
        `${command.label} ${command.description} ${command.keywords.join(' ')} ${command.shortcut ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
    const out: GroupedCommands[] = []
    for (const command of matched) {
      const last = out[out.length - 1]
      if (last && last.category === command.category) last.commands.push(command)
      else
        out.push({
          category: command.category,
          label: SLASH_CATEGORY_LABEL[command.category],
          commands: [command],
        })
    }
    return out
  }, [commands, query])

  const flat = useMemo(() => groups.flatMap((group) => group.commands), [groups])

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, flat.length - 1)))
  }, [flat.length])

  /* Every (re)open starts the highlight back at the FIRST item — the menu
     used to remember the last highlighted row across opens. */
  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  useEffect(() => {
    itemRefs.current.get(index)?.scrollIntoView({ block: 'nearest' })
  }, [index, open])

  // Track the caret: open when "/" starts a word, follow the typed query.
  // Inside a TABLE the menu never opens — cells are text-only (marks work,
  // blocks do not), so a typed "/" stays plain text, exactly like the
  // reference UI.
  useEffect(() => {
    if (!editor) return
    const sync = () => {
      if (editor.isActive('codeBlock') || editor.isActive('table')) {
        setOpen(false)
        return
      }
      const { from } = editor.state.selection
      const before = editor.state.doc.textBetween(Math.max(0, from - 40), from, '\n')
      const match = before.match(/(?:^|\s)\/([^\s/]*)$/)
      if (!match) {
        setOpen(false)
        slashPos.current = null
        return
      }
      const typed = match[1] ?? ''
      slashPos.current = from - typed.length - 1
      setQuery(typed)
      const coords = editor.view.coordsAtPos(from)
      const left = isMobile
        ? 14
        : Math.max(12, Math.min(coords.left, window.innerWidth - SLASH_MENU_WIDTH - 12))
      setAnchor({ top: coords.top, bottom: coords.bottom, left })
      setOpen(true)
    }
    editor.on('update', sync)
    editor.on('selectionUpdate', sync)
    return () => {
      editor.off('update', sync)
      editor.off('selectionUpdate', sync)
    }
  }, [editor, isMobile])

  /* Place the menu at the EXACT caret position, deciding below-vs-above
     from the list's REAL rendered height (a filtered “/vid” list is ~2 rows,
     the full menu is much taller). The menu renders once at the anchor, is
     measured, and is then settled: below when it fits, above when the space
     under the caret is short, clamped to whichever side has more room when
     neither fully fits. Runs after every query change that resizes the list. */
  useLayoutEffect(() => {
    if (!open) return
    const root = rootRef.current
    if (!root) return
    const GAP = 8
    const EDGE = 12
    const height = root.offsetHeight || SLASH_LIST_HEIGHT
    const roomBelow = window.innerHeight - anchor.bottom - GAP
    const roomAbove = anchor.top - GAP
    let top: number
    if (roomBelow >= height) {
      top = anchor.bottom + GAP
    } else if (roomAbove >= height) {
      top = anchor.top - GAP - height
    } else {
      // Neither side fits the whole list: take the roomier side and clamp.
      top =
        roomBelow >= roomAbove
          ? Math.min(anchor.bottom + GAP, window.innerHeight - height - EDGE)
          : Math.max(EDGE, anchor.top - GAP - height)
    }
    setPosition({
      top: Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE)),
      left: isMobile ? 14 : anchor.left,
    })
  }, [open, anchor, flat.length, query, isMobile])

  /* Outside click closes — on ANY pointerdown that is not on the menu
     itself (sidebar, header, a toolbar button, the desk…). Items still
     work: their own pointerdown lands INSIDE, so nothing is preempted
     and the click's apply() runs as before. Mobile especially needs
     this: tapping page chrome does not always move the caret, so the
     old caret-only dismissal left the menu hanging open. */
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return
      setOpen(false)
      slashPos.current = null
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  /* Any tray/toolbar icon that asks for ALL popups to close (the
     "click that icon menu and everything must close" rule). */
  useEffect(() => {
    const onBus = () => {
      setOpen(false)
      slashPos.current = null
    }
    return noteUiBus.subscribe(onBus)
  }, [])

  /* A click outside the editor (blur to page chrome) also closes. */
  useEffect(() => {
    if (!open || !editor) return
    const onBlur = () => {
      if (editor.isDestroyed) return
      if (editor.view.hasFocus()) return
      setOpen(false)
      slashPos.current = null
    }
    editor.on('blur', onBlur)
    return () => {
      editor.off('blur', onBlur)
    }
  }, [open, editor])

  // Keyboard navigation while open (capture phase beats the editor).
  useEffect(() => {
    if (!open || !editor) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        event.stopPropagation()
        setIndex((current) => (flat.length === 0 ? 0 : (current + 1) % flat.length))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        setIndex((current) => (flat.length === 0 ? 0 : (current - 1 + flat.length) % flat.length))
      } else if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        const command = flat[index]
        if (command) apply(command)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  })

  const apply = (command: SlashCommand) => {
    if (!editor) return
    const from = slashPos.current
    if (from !== null) {
      editor.chain().focus().deleteRange({ from, to: editor.state.selection.from }).run()
      /* The query was the line's only content: the caret's block is now an
         empty top-level text block. Select it as a NODE so the command's
         insertContent REPLACES it instead of splitting it — the module
         lands exactly where the + / slash was clicked or typed, with no
         stray empty line left above. Transforming commands (heading, list,
         quote, code) apply to the same selection in place. */
      const $from = editor.state.selection.$from
      if (
        $from.depth === 1 &&
        $from.parent.isTextblock &&
        $from.parent.content.size === 0
      ) {
        try {
          editor.view.dispatch(
            editor.state.tr.setSelection(
              NodeSelection.create(editor.state.doc, $from.before())
            )
          )
        } catch {
          // keep the plain caret selection on any resolver surprise
        }
      }
    }
    command.run(editor)
    // A module inserted from the menu never inherits the shade of the text
    // the caret sat on: drop any stored text-color / background marks so
    // what the user types into the new module starts uncolored (the
    // keepOnSplit:false mark spec guards Enter-splits the same way).
    const stored = editor.state.tr.storedMarks
    if (
      stored?.some(
        (mark) => mark.type.name === 'noteTextColor' || mark.type.name === 'noteTextBg'
      )
    ) {
      editor.view.dispatch(
        editor.state.tr.setStoredMarks(
          stored.filter(
            (mark) => mark.type.name !== 'noteTextColor' && mark.type.name !== 'noteTextBg'
          )
        )
      )
    }
    setOpen(false)
    slashPos.current = null
  }

  if (!open) return null

  const searching = query.trim().length > 0
  const activeCommand = flat[index]

  return (
    <div
      ref={rootRef}
      className="note-slash"
      style={{ top: position.top, left: position.left }}
      role="listbox"
      aria-label="Insert a block"
    >
      {flat.length === 0 ? (
        <div className="note-slash-empty">
          <p className="note-slash-empty-title">No blocks match “{query.trim()}”.</p>
          <p className="note-slash-empty-sub">
            Keep typing, or press esc to leave it as plain text.
          </p>
        </div>
      ) : (
        <div className="note-slash-list">
          {groups.map((group) => (
            <div key={group.category}>
              <p className="note-slash-group">{group.label}</p>
              {group.commands.map((command) => {
                const itemIndex = flat.indexOf(command)
                const Icon = command.icon
                return (
                  <button
                    key={command.id}
                    type="button"
                    ref={(node) => {
                      if (node) itemRefs.current.set(itemIndex, node)
                      else itemRefs.current.delete(itemIndex)
                    }}
                    role="option"
                    aria-selected={itemIndex === index}
                    className={cn('note-slash-item', itemIndex === index && 'is-active')}
                    onMouseEnter={() => setIndex(itemIndex)}
                    /* preventDefault on mousedown keeps the DOM focus (and
                       the ProseMirror caret) in the editor: without it the
                       button steals focus, the editor's blur handler closes
                       the menu BEFORE the click fires, and the "/" stays in
                       the text with nothing inserted (the reported bug). */
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => apply(command)}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate text-left">{command.label}</span>
                    {command.shortcut && (
                      <span className="note-slash-hint">{command.shortcut}</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
      <div className="note-slash-footer">
        <p>↑↓ move · ↵ insert · esc close</p>
        {activeCommand?.hint ? (
          <p className="ml-auto flex items-center gap-1 font-medium text-[hsl(var(--success))]">
            {activeCommand.hint}
          </p>
        ) : (
          searching && (
            <p className="ml-auto tabular-nums">
              {flat.length} of {commands.length}
            </p>
          )
        )}
      </div>
    </div>
  )
}
