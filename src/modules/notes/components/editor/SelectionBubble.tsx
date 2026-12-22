import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { useEditorState } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  Link as LinkIcon,
  Palette,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/useMediaQuery'
import { noteUiBus } from '../../bus'
import { NOTE_SHADES, shadeLabel } from '../../editor/colors'
import { useNoteEditor } from '../../editor/NoteEditorProvider'
import { normalizeLinkHref } from '../../utils/linkUrl'

interface BubbleAnchor {
  x: number
  y: number
}

type BubblePop = 'text' | 'link' | 'color' | 'align'

/* Palette widths — must match the CSS (.note-bubble-pop--text / --link /
   --color / the align trio). Used only for clamping. */
const POP_WIDTHS: Record<BubblePop, number> = {
  text: 208,
  link: 288,
  color: 288,
  align: 92,
}

const TEXT_STYLES = [
  { label: 'Text', glyph: 'Aa' },
  { label: 'Heading 1', glyph: 'H1' },
  { label: 'Heading 2', glyph: 'H2' },
  { label: 'Heading 3', glyph: 'H3' },
  { label: 'Heading 4', glyph: 'H4' },
  { label: 'Bullet list', glyph: '•' },
  { label: 'Numbered list', glyph: '1.' },
  { label: 'To-do list', glyph: '☑' },
  { label: 'Quote', glyph: '❝' },
] as const

export function SelectionBubble() {
  const editor = useNoteEditor()
  const isMobile = useIsMobile()
  const [anchor, setAnchor] = useState<BubbleAnchor | null>(null)
  const [openPop, setOpenPop] = useState<BubblePop | null>(null)
  const [popLeft, setPopLeft] = useState(0)
  const [linkValue, setLinkValue] = useState('')
  const [size, setSize] = useState({ w: 384, h: 34 })
  const rootRef = useRef<HTMLDivElement>(null)
  /* Mirror of `openPop` read inside the selection-tracking effect (which
     binds its listeners once): while ANY sub-palette is open the bubble
     must never hide — the link input takes focus from the editor, and the
     blur → hide → unmount used to kill the pop before a URL could be
     typed (the "toolbar link is broken" bug). */
  const openPopRef = useRef<BubblePop | null>(null)
  openPopRef.current = openPop

  const flags = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null
      let block = 'Text'
      if (current.isActive('heading', { level: 1 })) block = 'Heading 1'
      else if (current.isActive('heading', { level: 2 })) block = 'Heading 2'
      else if (current.isActive('heading', { level: 3 })) block = 'Heading 3'
      else if (current.isActive('heading', { level: 4 })) block = 'Heading 4'
      else if (current.isActive('bulletList')) block = 'Bullet list'
      else if (current.isActive('orderedList')) block = 'Numbered list'
      else if (current.isActive('taskList')) block = 'To-do list'
      else if (current.isActive('blockquote')) block = 'Quote'
      return {
        block,
        /* Cells are text-only: while the selection is inside a table the
           “turn into” block switcher hides (headings/lists/quote cannot
           apply) and Code always applies the INLINE mark — never a code
           block — exactly like the reference UI. */
        inTable: current.isActive('table'),
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        code: current.isActive('code'),
        link: current.isActive('link'),
        color: String(current.getAttributes('noteTextColor').shade ?? '') || null,
        bg: String(current.getAttributes('noteTextBg').shade ?? '') || null,
        /* Current paragraph/heading alignment — drives the Align button's
           icon + the highlighted option in the vertical trio. */
        align: current.isActive({ textAlign: 'center' })
          ? ('center' as const)
          : current.isActive({ textAlign: 'right' })
            ? ('right' as const)
            : ('left' as const),
      }
    },
  })

  // Track the selection and keep the toolbar parked above it. The
  // toolbar's LIFE is driven ONLY by the live selection/focus state — it
  // appears whenever a text selection exists in a focused editor (body,
  // callout, table cell, everywhere) and disappears the moment that state
  // goes away. Nothing here ever races a mouse gesture.
  useEffect(() => {
    if (!editor) return
    const update = () => {
      if (editor.isDestroyed) {
        setAnchor(null)
        return
      }
      // A sub-palette is open (link input, colors…): freeze the position
      // and never hide. The palette owns the focus while it is open, and
      // ProseMirror dispatches a focus-sync transaction in the
      // blur-before-focus window when the palette input mounts — checking
      // hasFocus()/activeElement there would kill the palette before a URL
      // could be typed. Every palette-closing path (outside mousedown,
      // Escape, apply, swatch pick) resolves the anchor itself, so this
      // freeze can never strand a stale toolbar.
      if (openPopRef.current) return
      if (document.body.classList.contains('note-dragging-active')) {
        setAnchor(null)
        return
      }
      const { state, view } = editor
      const { from, to, empty } = state.selection
      if (empty || !view.hasFocus() || editor.isActive('codeBlock')) {
        setAnchor(null)
        return
      }
      // Widgets own their controls: a node selection (image, divider, file,
      // embed…) shows its own Notion-style toolbar, never the text bubble.
      if (state.selection instanceof NodeSelection) {
        setAnchor(null)
        return
      }
      // ANY other text selection shows the bubble — single blocks, ranges
      // spanning several blocks, and text inside table cells alike. The old
      // code used to hide for multi-block ranges, which read as “the
      // toolbar only works sometimes”.
      try {
        const start = view.coordsAtPos(from)
        const end = view.coordsAtPos(to, -1)
        const top = Math.min(start.top, end.top)
        const centerX = (Math.min(start.left, end.left) + Math.max(start.right, end.right)) / 2
        setAnchor({ x: centerX, y: top })
      } catch {
        setAnchor(null) // coords unavailable at this position (end of doc)
      }
    }
    const hide = () => {
      // While ANY sub-palette is open the editor's blur is EXPECTED —
      // the palette (link input) owns the focus, and React mounts it in a
      // blur-before-focus window where activeElement is still body for a
      // frame, so a contains()-check there would kill the palette before a
      // URL can be typed (the old “toolbar link is broken” bug). The
      // palette's own dismissal paths (outside mousedown, Escape, apply)
      // handle closing it — and each of them also resolves the anchor.
      if (openPopRef.current) return
      setAnchor(null)
      setOpenPop(null)
    }
    update()
    editor.on('selectionUpdate', update)
    editor.on('transaction', update)
    editor.on('blur', hide)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', hide)
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('transaction', update)
      editor.off('blur', hide)
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', hide)
    }
  }, [editor])

  // Clicking outside the bubble closes the open sub-palette — and the
  // toolbar itself then follows the SELECTION, never the mouse button:
  // the same click either collapses the selection (a click inside the
  // editor dispatches a caret transaction) or blurs the editor (a click
  // on page chrome / the sidebar), and either way ONE click removes the
  // whole toolbar. The mousedown never clears the anchor directly, so it
  // can never race a selection gesture the way the old version did
  // (that race is what made the toolbar feel “completely removed”).
  useEffect(() => {
    if (!editor) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (rootRef.current?.contains(target)) return
      // Nothing open: visibility is selection-driven — let the click's
      // own selection/blur transaction do the dismissing.
      if (!openPopRef.current) return
      setOpenPop(null)
      // The palette owned the focus; once it is gone a click that did not
      // return the caret to the editor must take the toolbar with it.
      window.setTimeout(() => {
        if (editor.isDestroyed) return
        if (rootRef.current?.contains(document.activeElement)) return
        if (editor.view.hasFocus()) return
        setAnchor(null)
      }, 0)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [editor])

  // Escape closes the palette — and with no palette open it dismisses the
  // toolbar itself (same as clicking away).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (openPopRef.current) {
        setOpenPop(null)
        // Hand the caret back so the toolbar recomputes from the live
        // selection (stays when text is still selected, hides when not).
        try {
          editor?.view.focus()
        } catch {
          /* view torn down mid-close (note switched) */
        }
      } else {
        setAnchor(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor])

  // Any toolbar/tray icon that asks for all popups to close drops the
  // open sub-palette too; the toolbar itself stays selection-driven.
  useEffect(
    () => noteUiBus.subscribe((event) => {
      if (event.type === 'close-popups') setOpenPop(null)
    }),
    []
  )

  // Measure the real toolbar box (it can wrap on small screens) so it stays
  // centered above the selection instead of drifting on the first frame.
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el || !anchor) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    if (w !== size.w || h !== size.h) setSize({ w, h })
  }, [anchor, size.w, size.h])

  // Phones: the floating toolbar never mounts — the bottom accessory bar
  // (MobileFormatBar) is the ONE formatting surface there, per the spec.
  if (!editor || !flags || !anchor || isMobile) return null

  /* Responsive placement: the toolbar must always sit fully inside the
     VISIBLE area. On phones the canvas is nearly the whole screen anyway,
     so the clamp is the viewport itself (the old canvas-only clamp pushed
     the bubble off-screen on small widths). The bar wraps (see notes.css
     .note-bubble media queries) and its real size is measured above, so
     a two-row bar still lands above the selection. */
  const viewportW = window.innerWidth || 0
  const finalLeft = Math.min(
    Math.max(anchor.x - size.w / 2, 8),
    Math.max(8, viewportW - size.w - 8)
  )
  /* Prefer above the selection; when there is no room there (first line,
     small screens) drop below it instead of covering the selected text. */
  const aboveY = anchor.y - size.h - 6
  const belowY = Math.min(anchor.y + 26, Math.max(8, window.innerHeight - size.h - 8))
  const finalTop = aboveY >= 8 ? aboveY : belowY

  /* Open a sub-palette anchored UNDER ITS TRIGGER BUTTON, not at the
     bar's left edge: center on the button, then clamp so the palette
     never leaves the viewport (the old left:0 made every pop open at
     the START of the bar, far from the button that opened it). */
  const togglePop = (pop: BubblePop, event: ReactMouseEvent<HTMLButtonElement>) => {
    if (openPop === pop) {
      setOpenPop(null)
      return
    }
    const bar = rootRef.current
    const btn = event.currentTarget
    if (bar && btn) {
      const b = btn.getBoundingClientRect()
      const r = bar.getBoundingClientRect()
      const w = POP_WIDTHS[pop]
      let left = b.left - r.left + b.width / 2 - w / 2
      const minLeft = 8 - r.left
      const maxLeft = Math.max(minLeft, window.innerWidth - 8 - r.left - w)
      left = Math.min(Math.max(left, minLeft), maxLeft)
      setPopLeft(left)
    }
    setOpenPop(pop)
  }

  const applyLink = () => {
    const href = normalizeLinkHref(linkValue)
    if (!href) editor.chain().focus().unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
    setOpenPop(null)
    editor.view.focus()
  }

  /* Code — Notion's split:
     · selection inside ONE text block → inline code mark;
     · selection spanning 2+ blocks/lines → ONE code block, the selected
       lines preserved as its content (never a broken inline-code span
       across a paragraph break).
     Inside a table, cells are text-only: the inline mark always applies. */
  const applyCode = () => {
    const { state } = editor
    const { from, to, empty } = state.selection
    if (empty) return
    if (flags.inTable) {
      editor.chain().focus().toggleCode().run()
      return
    }
    const sameBlock = state.selection.$from.sameParent(state.selection.$to)
    if (sameBlock) {
      editor.chain().focus().toggleCode().run()
      return
    }
    const text = state.doc.textBetween(from, to, '\n')
    if (!text.trim()) return
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from, to },
        {
          type: 'codeBlock',
          attrs: { language: 'typescript' },
          content: [{ type: 'text', text }],
        }
      )
      .run()
  }

  const setBlock = (label: string) => {
    const chain = editor.chain().focus()
    if (label === 'Text') chain.setParagraph().run()
    else if (label === 'Heading 1') chain.toggleHeading({ level: 1 }).run()
    else if (label === 'Heading 2') chain.toggleHeading({ level: 2 }).run()
    else if (label === 'Heading 3') chain.toggleHeading({ level: 3 }).run()
    else if (label === 'Heading 4') chain.toggleHeading({ level: 4 }).run()
    else if (label === 'Bullet list') chain.toggleBulletList().run()
    else if (label === 'Numbered list') chain.toggleOrderedList().run()
    else if (label === 'To-do list') chain.toggleTaskList().run()
    else if (label === 'Quote') chain.toggleBlockquote().run()
    setOpenPop(null)
  }

  return (
    <div
      ref={rootRef}
      className="note-bubble"
      style={{ top: finalTop, left: finalLeft }}
      role="toolbar"
      aria-label="Formatting"
    >
      {/*Block switcher: Text / headings / lists / quote — hidden inside
         tables, where cells are text-only. */}
      {!flags.inTable && (
        <BubbleButton
          label="Turn into"
          active={openPop === 'text'}
          className="note-bubble-text"
          onClick={(event) => togglePop('text', event)}
        >
          <span className="tabular-nums">{flags.block}</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </BubbleButton>
      )}

      {!flags.inTable && <span className="note-bubble-split" />}

      <BubbleButton
        label="Bold"
        active={flags.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton
        label="Italic"
        active={flags.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton
        label="Underline"
        active={flags.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton
        label="Strikethrough"
        active={flags.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </BubbleButton>

      <span className="note-bubble-split" />

      <BubbleButton
        label="Link"
        active={flags.link || openPop === 'link'}
        onClick={(event) => {
          setLinkValue(editor.getAttributes('link').href ?? '')
          togglePop('link', event)
        }}
      >
        <LinkIcon className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton label="Code" active={flags.code} onClick={applyCode}>
        <Code className="h-3.5 w-3.5" />
      </BubbleButton>

      <span className="note-bubble-split" />

      <BubbleButton
        label="Text color & highlight"
        active={Boolean(flags.color) || Boolean(flags.bg) || openPop === 'color'}
        onClick={(event) => togglePop('color', event)}
      >
        <Palette className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton
        label="Highlight"
        active={Boolean(flags.bg)}
        onClick={(event) => togglePop('color', event)}
      >
        <Highlighter className="h-3.5 w-3.5" />
      </BubbleButton>
      <BubbleButton
        label={`Align ${flags.align}`}
        active={openPop === 'align'}
        onClick={(event) => togglePop('align', event)}
      >
        {flags.align === 'center' ? (
          <AlignCenter className="h-3.5 w-3.5" />
        ) : flags.align === 'right' ? (
          <AlignRight className="h-3.5 w-3.5" />
        ) : (
          <AlignLeft className="h-3.5 w-3.5" />
        )}
      </BubbleButton>
      <BubbleButton
        label="Clear formatting"
        onClick={() =>
          editor
            .chain()
            .focus()
            .clearNodes()
            .unsetAllMarks()
            .setNoteTextColor(null)
            .setNoteTextBg(null)
            .run()
        }
      >
        <RemoveFormatting className="h-3.5 w-3.5" />
      </BubbleButton>

      {openPop === 'text' && (
        <div
          className="note-bubble-pop note-bubble-pop--text"
          style={{ left: popLeft }}
          role="menu"
          aria-label="Turn into"
        >
          {TEXT_STYLES.map((item) => (
            <button
              key={item.label}
              type="button"
              className={cn('note-pop-item', flags.block === item.label && 'is-active')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setBlock(item.label)}
            >
              <span className="text-muted-foreground w-6 shrink-0 text-center font-mono text-[12px] font-semibold">
                {item.glyph}
              </span>
              {item.label}
              {flags.block === item.label && <Check className="ml-auto h-3.5 w-3.5" />}
            </button>
          ))}
        </div>
      )}

      {openPop === 'link' && (
        <form
          className="note-bubble-pop note-bubble-pop--link"
          style={{ left: popLeft }}
          onSubmit={(event) => {
            event.preventDefault()
            applyLink()
          }}
        >
          <input
            autoFocus
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            placeholder="https://"
            aria-label="Link URL"
            className="border-border bg-background text-foreground placeholder:text-muted-foreground/60 focus:border-primary/60 w-full rounded-md border px-2.5 py-1.5 text-[13px] transition-colors duration-150 outline-none"
          />
          <div className="text-muted-foreground mt-1.5 flex items-center justify-between px-1 text-[11px]">
            <span>Press Enter to apply</span>
            {flags.link && (
              <button
                type="button"
                className="hover:text-foreground transition-colors"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  editor.chain().focus().unsetLink().run()
                  setOpenPop(null)
                  editor.view.focus()
                }}
              >
                Remove link
              </button>
            )}
          </div>
        </form>
      )}

      {openPop === 'color' && (
        <div className="note-bubble-pop note-bubble-pop--color" style={{ left: popLeft }}>
          <p className="text-muted-foreground px-1 pb-1.5 text-[11px] font-semibold">Text color</p>
          <div className="grid grid-cols-10 gap-1 px-1 pb-2">
            <Swatch
              title="Default"
              className="is-default"
              active={!flags.color}
              onClick={() => {
                editor.chain().focus().setNoteTextColor(null).run()
                setOpenPop(null)
              }}
            />
            {NOTE_SHADES.map((shade) => (
              <Swatch
                key={shade.name}
                title={shade.label}
                style={{ background: `var(--note-fg-${shade.name})` }}
                active={flags.color === shade.name}
                onClick={() => {
                  editor.chain().focus().setNoteTextColor(shade.name).run()
                  setOpenPop(null)
                }}
              />
            ))}
          </div>
          <p className="text-muted-foreground px-1 pb-1.5 text-[11px] font-semibold">Background</p>
          <div className="grid grid-cols-10 gap-1 px-1 pb-1">
            <Swatch
              title="No highlight"
              className="is-default"
              active={!flags.bg}
              onClick={() => {
                editor.chain().focus().setNoteTextBg(null).run()
                setOpenPop(null)
              }}
            />
            {NOTE_SHADES.map((shade) => (
              <Swatch
                key={shade.name}
                title={shade.label}
                style={{ background: `var(--note-bg-${shade.name})` }}
                active={flags.bg === shade.name}
                onClick={() => {
                  editor.chain().focus().setNoteTextBg(shade.name).run()
                  setOpenPop(null)
                }}
              />
            ))}
          </div>
          <p className="text-muted-foreground px-1 pt-1.5 text-[11px]">
            {shadeLabel(flags.color)} text · {shadeLabel(flags.bg)} background
          </p>
        </div>
      )}

      {openPop === 'align' && (
        <div className="note-bubble-pop note-bubble-align" style={{ left: popLeft }}>
          {(
            [
              ['left', AlignLeft, 'Align left'],
              ['center', AlignCenter, 'Align center'],
              ['right', AlignRight, 'Align right'],
            ] as const
          ).map(([value, Icon, title]) => (
            <button
              key={value}
              type="button"
              title={title}
              aria-label={title}
              aria-pressed={flags.align === value}
              className={cn('note-bubble-btn', flags.align === value && 'is-active')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => editor.chain().focus().setTextAlign(value).run()}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function BubbleButton({
  label,
  active,
  onClick,
  className,
  children,
}: {
  label: string
  active?: boolean
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // Keep the editor selection alive while clicking the toolbar.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(className ?? 'note-bubble-btn', active && 'is-active')}
    >
      {children}
    </button>
  )
}

function Swatch({
  title,
  className,
  style,
  active,
  onClick,
}: {
  title: string
  className?: string
  style?: CSSProperties
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      style={style}
      className={cn('note-swatch', className, active && 'is-active')}
    >
      {active && <Check className="h-3 w-3" strokeWidth={2.5} />}
    </button>
  )
}
