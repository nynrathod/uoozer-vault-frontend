import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Copy } from 'lucide-react'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { common, createLowlight } from 'lowlight'
import { TextSelection } from '@tiptap/pm/state'
import {
  ReactNodeViewRenderer,
  NodeViewWrapper,
  NodeViewContent,
  type NodeViewProps,
} from '@tiptap/react'
import { NOTE_COPY_FEEDBACK_MS } from '../../constants'

/* One lowlight instance for the whole notes module: the `common` preset
   (37 grammars) covers every language the picker offers, and the jsx/tsx
   names alias onto the javascript/typescript grammars so those picks light
   up too. Tokens arrive as hljs-* decoration classes — §27 of notes.css
   paints ONLY their colors (no background ever changes). */
const lowlight = createLowlight(common)
lowlight.registerAlias('javascript', ['jsx'])
lowlight.registerAlias('typescript', ['tsx'])

const LANGUAGES = [
  'typescript',
  'javascript',
  'tsx',
  'jsx',
  'json',
  'html',
  'css',
  'python',
  'go',
  'rust',
  'java',
  'c',
  'cpp',
  'csharp',
  'sql',
  'bash',
  'yaml',
  'toml',
  'markdown',
  'text',
]

function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const [copied, setCopied] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [langQuery, setLangQuery] = useState('')
  const [langIndex, setLangIndex] = useState(0)
  const popRef = useRef<HTMLDivElement | null>(null)
  const langBtnRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const language = String(node.attrs.language || 'text')

  /* Close the language popover on outside interaction / Escape. The LANG
     BUTTON itself counts as inside: its mousedown used to run this handler
     first (close) and its click second (toggle) — re-opening instantly, so
     the dropdown could never be closed from its own button. */
  useEffect(() => {
    if (!langOpen) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (popRef.current?.contains(target)) return
      if (langBtnRef.current?.contains(target)) return
      setLangOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLangOpen(false)
    }
    /* The popover is a viewport-fixed layer anchored to the language
       button: a scroll under it (or a window resize, which re-flows the
       centered column with no scroll event) would detach it from the
       button, so both close it. Scrolls that start INSIDE the popover's
       own list are ignored — wheeling the language list is normal use. */
    const onShift = (event: Event) => {
      const target = event.target
      if (target instanceof Node && popRef.current?.contains(target)) return
      setLangOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onShift, true)
    window.addEventListener('resize', onShift)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onShift, true)
      window.removeEventListener('resize', onShift)
    }
  }, [langOpen])

  /* Focus the filter field when the popover opens; the highlighted index
     follows the filter result. */
  useEffect(() => {
    if (langOpen) {
      setLangQuery('')
      setLangIndex(Math.max(0, LANGUAGES.indexOf(language)))
      const frame = requestAnimationFrame(() => searchRef.current?.focus())
      return () => cancelAnimationFrame(frame)
    }
    return undefined
  }, [langOpen, language])

  const matches = useMemo(() => {
    const query = langQuery.trim().toLowerCase()
    if (!query) return LANGUAGES
    return LANGUAGES.filter((item) => item.includes(query))
  }, [langQuery])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent)
      setCopied(true)
      window.setTimeout(() => setCopied(false), NOTE_COPY_FEEDBACK_MS)
    } catch {
      setCopied(false)
    }
  }

  const pick = (item: string) => {
    updateAttributes({ language: item })
    setLangOpen(false)
    // Hand focus back so typing continues INSIDE the code block right away.
    try {
      editor.commands.focus()
    } catch {
      /* editor torn down mid-click (note switched) */
    }
  }

  /* Viewport coords from the language button, clamped to the viewport
     (the pop is 200px wide, ~264px tall at most). Re-measured on every
     render — each filter keystroke re-anchors it to the button. */
  const anchor = langBtnRef.current?.getBoundingClientRect()
  const popLeft = anchor ? Math.max(8, Math.min(anchor.left, window.innerWidth - 216)) : 8
  const popTop = anchor ? Math.min(anchor.bottom + 6, Math.max(8, window.innerHeight - 300)) : 8

  return (
    <NodeViewWrapper className="note-code" spellCheck={false}>
      <div className="note-code-head" contentEditable={false}>
        <button
          type="button"
          className="note-code-lang"
          ref={langBtnRef}
          aria-haspopup="listbox"
          aria-expanded={langOpen}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setLangOpen((open) => !open)}
          title="Change language"
        >
          {language}
          <ChevronDown className="h-3 w-3" strokeWidth={2} />
        </button>
        <button
          type="button"
          className="note-code-copy"
          onClick={() => void copy()}
          title={copied ? 'Copied' : 'Copy code'}
          contentEditable={false}
          aria-label="Copy code"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" />
      </pre>
      {langOpen &&
        createPortal(
          <div
            className="note-code-langpop"
            ref={popRef}
            role="listbox"
            aria-label="Code language"
            contentEditable={false}
            style={{ left: popLeft, top: popTop }}
          >
            <input
              ref={searchRef}
              className="note-code-langpop-search"
              value={langQuery}
              onChange={(event) => setLangQuery(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setLangIndex((index) => Math.min(index + 1, matches.length - 1))
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setLangIndex((index) => Math.max(index - 1, 0))
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  const pickItem = matches[Math.min(langIndex, matches.length - 1)]
                  if (pickItem) pick(pickItem)
                } else if (event.key === 'Tab') {
                  event.preventDefault()
                  const pickItem = matches[Math.min(langIndex, matches.length - 1)]
                  if (pickItem) pick(pickItem)
                }
              }}
              placeholder="Filter languages…"
              aria-label="Filter languages"
              spellCheck={false}
            />
            <div className="note-code-langpop-list">
              {matches.map((item, index) => (
                <button
                  key={item}
                  type="button"
                  role="option"
                  aria-selected={item === language}
                  className={`note-code-langpop-item${item === language ? 'is-active' : ''}${index === Math.min(langIndex, matches.length - 1) ? 'is-pointed' : ''}`}
                  onMouseEnter={() => setLangIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(item)}
                >
                  {item}
                  {item === language && (
                    <Check className="note-code-langpop-check" strokeWidth={2.2} />
                  )}
                </button>
              ))}
              {matches.length === 0 && (
                <p className="note-code-langpop-empty">No language matches “{langQuery}”.</p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  )
}

export const VaultCodeBlock = CodeBlockLowlight.extend({
  addOptions() {
    return {
      lowlight,
      languageClassPrefix: 'language-',
      exitOnTripleEnter: true,
      exitOnArrowDown: true,
      exitOnArrowUp: true,
      defaultLanguage: null,
      enableTabIndentation: false,
      tabSize: 2,
      HTMLAttributes: {},
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },

  /* Ctrl/Cmd+A inside the block selects ONLY the code (first press). The
     default Mod-a maps to selectAll, which grabs the WHOLE note — so
     “select all + delete” in a code block used to wipe the page. Here the
     first press spans just this block's inner content (so Backspace deletes
     exactly the code); a second press, or one pressed outside a block,
     falls through to the editor-wide select-all. */
  addKeyboardShortcuts() {
    return {
      'Mod-a': () => {
        const editor = this.editor
        if (editor.isDestroyed) return false
        const { state, view } = editor
        const { $from, from, to, empty } = state.selection
        if (!empty && !(state.selection instanceof TextSelection)) return false
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          const node = $from.node(depth)
          if (node.type !== this.type) continue
          const start = $from.start(depth)
          const end = $from.end(depth)
          if (from === start && to === end) return false // already all-code → document select-all
          const selection = TextSelection.create(state.doc, start, end)
          view.dispatch(state.tr.setSelection(selection))
          view.focus()
          return true
        }
        return false
      },
    }
  },
})
