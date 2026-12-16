import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { mergeAttributes, Node as TiptapNode } from '@tiptap/core'
import { Bookmark as BookmarkIcon, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react'
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function normalizeUrl(raw: string): string {
  const value = raw.trim()
  if (!value) return ''
  return /^https?:\/\//i.test(value) ? value : `https://${value}`
}

/* Zero-knowledge metadata fetch: the CLIENT reads the page directly (no
   third-party preview service to leak the URL to); when CORS blocks it
   the card falls back to the host name — quiet, private, still useful. */
async function fetchPageMeta(url: string): Promise<{
  title: string | null
  description: string | null
  image: string | null
}> {
  const out: { title: string | null; description: string | null; image: string | null } = {
    title: null,
    description: null,
    image: null,
  }
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit' })
    if (!response.ok) return out
    const html = (await response.text()).slice(0, 300_000)
    const pick = (re: RegExp): string | null => re.exec(html)?.[1]?.trim() ?? null
    const decode = (value: string): string =>
      value
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
    const title =
      pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ??
      pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ??
      pick(/<title[^>]*>([^<]+)<\/title>/i)
    const description =
      pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ??
      pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) ??
      pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    let image =
      pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
      pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
    if (image) {
      try {
        image = new URL(decode(image), url).toString()
      } catch {
        image = null
      }
    }
    out.title = title ? decode(title).slice(0, 140) : null
    out.description = description ? decode(description).slice(0, 300) : null
    out.image = image
  } catch {
    /* CORS or offline — the card falls back to the host name + placeholder */
  }
  return out
}

/** The 150px thumbnail tile (Notes-Bookmark-Slash sheet · 4/5): the og
 *  image when the page offers one, otherwise the quiet hills placeholder. */
function ThumbTile({ src, alt }: { src?: string | null; alt: string }) {
  if (src) {
    return (
      <span className="note-bookmark-thumb">
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={(event) => {
            event.currentTarget.style.display = 'none'
          }}
        />
      </span>
    )
  }
  return (
    <span className="note-bookmark-thumb is-empty" aria-hidden="true">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 5h18v14H3z" />
        <path d="M3 16l5-5 5 5 3-3 5 5" />
      </svg>
    </span>
  )
}

/** The fetching skeleton (sheet · 3): three quiet bars + a blank tile. */
function FetchingCard() {
  return (
    <span className="note-bookmark-card is-fetching" aria-label="Fetching link preview">
      <span className="note-bookmark-skel">
        <i style={{ width: '40%' }} />
        <i style={{ width: '80%' }} />
        <i style={{ width: '25%' }} />
      </span>
      <span className="note-bookmark-thumb is-empty" aria-hidden="true" />
    </span>
  )
}

function BookmarkView({ node, updateAttributes, deleteNode, editor, getPos }: NodeViewProps) {
  const url = String(node.attrs.url ?? '')
  const [formOpen, setFormOpen] = useState(!url)
  const [menuOpen, setMenuOpen] = useState(false)
  const [draftUrl, setDraftUrl] = useState(url)
  const [fetching, setFetching] = useState(false)
  const [copied, setCopied] = useState(false)
  const formRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLButtonElement | null>(null)
  /* Viewport coords for the ⋯ dropdown. It renders in a PORTAL to
     document.body (see below): inside the node view the same fixed
     layer could be captured by an ancestor's containing block — or left
     stranded when a resize re-flows the centered column with no scroll —
     which is how it came to float far from its ⋯ button. At body level
     `fixed` means the viewport, so nothing in the editor or the app
     shell can clip, capture or re-anchor it. */
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)

  /* Close the popup / ⋯ menu on outside interaction. Outside click just
     collapses the form to the quiet “Add a web bookmark” pill — nothing is
     mandatory; ESCAPE on an empty bookmark removes the block. */
  useEffect(() => {
    if (!formOpen && !menuOpen) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (formOpen && !formRef.current?.contains(target)) setFormOpen(false)
      /* The ⋯ trigger itself is left to its click handler, so an open
         menu toggles shut instead of closing (mousedown) and instantly
         re-opening (click). */
      if (
        menuOpen &&
        !menuRef.current?.contains(target) &&
        !moreRef.current?.contains(target)
      ) {
        setMenuOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setFormOpen(false)
        if (!url && !draftUrl.trim()) deleteNode()
      }
    }
    /* The dropdown is a viewport-fixed layer: scrolling the page under
       it would leave it stranded at stale coords, and so would resizing
       the window (the centered column re-flows without any scroll
       event) — any scroll or resize closes it instead. */
    const onShift = () => {
      if (menuOpen) setMenuOpen(false)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draftUrl read on key events only
  }, [formOpen, menuOpen, url, draftUrl])

  /** Saves the URL, then quietly fills in whatever the page offers. */
  const submit = async () => {
    const next = normalizeUrl(draftUrl)
    if (!next) {
      // An empty submit quietly removes the never-finished block.
      deleteNode()
      return
    }
    setFormOpen(false)
    await loadMeta(next)
  }

  /** Fetches the page meta and writes it into the block. Shared by the
   *  form's Create and the paste-as-bookmark path below. */
  const loadMeta = async (next: string) => {
    setFetching(true)
    updateAttributes({
      url: next,
      title: '',
      description: '',
      image: null,
    })
    const meta = await fetchPageMeta(next)
    setFetching(false)
    // The block may have been deleted while fetching — updateAttributes
    // throws on a dead view, so guard the write-back.
    if (!meta.title && !meta.description && !meta.image) return
    try {
      updateAttributes({
        title: meta.title ?? '',
        description: meta.description ?? '',
        image: meta.image ?? null,
      })
    } catch {
      /* node view gone (note switched); the fetched meta is simply dropped */
    }
  }

  /* A bookmark that ARRIVES with a URL but no fetched meta — the paste-as
     flow (“Paste as → Bookmark”, exactly the case that never loaded) — runs
     the same fetch the form runs, once, on mount. Blocks loaded from a saved
     document carry their title already and never re-fetch. */
  useEffect(() => {
    if (!url || node.attrs.title || node.attrs.description || node.attrs.image) return
    let alive = true
    setFetching(true)
    void fetchPageMeta(url).then((meta) => {
      if (!alive) return
      setFetching(false)
      if (!meta.title && !meta.description && !meta.image) return
      try {
        updateAttributes({
          title: meta.title ?? '',
          description: meta.description ?? '',
          image: meta.image ?? null,
        })
      } catch {
        /* node view gone mid-fetch — nothing to write */
      }
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot fetch on insert
  }, [])

  const openForm = () => {
    setDraftUrl(url)
    setMenuOpen(false)
    setFormOpen(true)
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      /* clipboard unavailable — nothing to show */
    }
  }

  /** Bookmark → Embed with the same URL (the card keeps its source). */
  const turnIntoEmbed = () => {
    setMenuOpen(false)
    try {
      const raw = typeof getPos === 'function' ? getPos() : undefined
      const pos = typeof raw === 'number' ? raw : editor.view.state.selection.from
      editor
        .chain()
        .focus()
        .insertContentAt(pos, { type: 'embed', attrs: { url, allowed: 'never' } })
        .run()
      // The embed lands in this block's place; the bookmark itself goes.
      deleteNode()
    } catch {
      /* editor torn down (note switched) */
    }
  }

  /* Opens the ⋯ dropdown anchored to its button — a body-level fixed
     layer (the portal below puts it outside every ancestor), clamped to
     the viewport; the layout pass below trues up the clamp against the
     menu's real rendered size. */
  const toggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false)
      return
    }
    const rect = moreRef.current?.getBoundingClientRect()
    if (rect) {
      setMenuPos({
        top: Math.min(rect.bottom + 6, window.innerHeight - 120),
        left: Math.max(8, Math.min(rect.right - 140, window.innerWidth - 148)),
      })
    }
    setMenuOpen(true)
  }

  useLayoutEffect(() => {
    if (!menuOpen || !menuPos) return
    const rect = menuRef.current?.getBoundingClientRect()
    if (!rect) return
    const pad = 8
    const rightOver = rect.right - (window.innerWidth - pad)
    const bottomOver = rect.bottom - (window.innerHeight - pad)
    if (rightOver <= 0 && bottomOver <= 0) return
    setMenuPos((pos) => {
      if (!pos) return pos
      const left = rightOver > 0 ? Math.max(pad, pos.left - rightOver) : pos.left
      const top = bottomOver > 0 ? Math.max(pad, pos.top - bottomOver) : pos.top
      return left === pos.left && top === pos.top ? pos : { top, left }
    })
  }, [menuOpen, menuPos])

  if (!url && !formOpen) {
    return (
      <NodeViewWrapper className="note-bookmark" contentEditable={false}>
        <button type="button" className="note-bookmark-add" onClick={() => setFormOpen(true)}>
          <BookmarkIcon className="h-[18px] w-[18px]" strokeWidth={1.6} />
          Add a web bookmark
        </button>
      </NodeViewWrapper>
    )
  }

  if (formOpen) {
    return (
      <NodeViewWrapper className="note-bookmark" contentEditable={false}>
        <div
          className="note-bookmark-pop"
          ref={formRef}
          role="dialog"
          aria-label="Create a web bookmark"
        >
          <input
            className="note-bookmark-pop-input"
            autoFocus
            value={draftUrl}
            onChange={(event) => setDraftUrl(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') {
                event.preventDefault()
                void submit()
              }
            }}
            placeholder="Paste a link…"
            aria-label="Bookmark URL"
            spellCheck={false}
            inputMode="url"
          />
          <button type="button" className="note-bookmark-create" onClick={() => void submit()}>
            Create
          </button>
        </div>
      </NodeViewWrapper>
    )
  }

  const host = hostOf(url)
  const title = String(node.attrs.title || host || url)
  const description = String(node.attrs.description ?? '')
  const image = typeof node.attrs.image === 'string' && node.attrs.image ? node.attrs.image : null

  /* Fetching — the skeleton card (sheet · 3). */
  if (fetching) {
    return (
      <NodeViewWrapper className="note-bookmark" contentEditable={false}>
        <FetchingCard />
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      className="note-bookmark"
      contentEditable={false}
      data-fetching="false"
    >
      <div className="note-bookmark-card">
        <a
          className="note-bookmark-main"
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          <span className="note-bookmark-text">
            <b className="note-bookmark-title">{title}</b>
            {description && <span className="note-bookmark-desc">{description}</span>}
            <span className="note-bookmark-host">
              <i className="note-bookmark-host-dot" aria-hidden="true">
                {(host[0] ?? '?').toUpperCase()}
              </i>
              {host}
            </span>
          </span>
          <ThumbTile src={image} alt={title} />
        </a>
        {/* Hover: the three quiet actions appear (sheet · 5). */}
        <div className="note-bookmark-tools">
          <button
            type="button"
            className="note-bookmark-tool"
            title={copied ? 'Copied' : 'Copy link'}
            onClick={() => void copyLink()}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <button
            type="button"
            className="note-bookmark-tool"
            title="Turn this bookmark into an embed"
            onClick={turnIntoEmbed}
          >
            Turn into embed
          </button>
          <button
            type="button"
            className="note-bookmark-tool is-more"
            title="Bookmark actions"
            aria-label="Bookmark actions"
            aria-expanded={menuOpen}
            ref={moreRef}
            onClick={toggleMenu}
          >
            <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
      {menuOpen &&
        menuPos &&
        createPortal(
          <div
            className="note-bookmark-menu"
            ref={menuRef}
            role="menu"
            aria-label="Bookmark actions"
            style={{ top: menuPos.top, left: menuPos.left }}
          >
            <button type="button" role="menuitem" onClick={openForm}>
              <PencilLine className="h-3.5 w-3.5" strokeWidth={1.6} /> Edit URL
            </button>
            <button type="button" role="menuitem" className="is-danger" onClick={() => deleteNode()}>
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} /> Remove
            </button>
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  )
}

export const Bookmark = TiptapNode.create({
  name: 'bookmark',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      url: { default: '' },
      title: { default: '' },
      description: { default: '' },
      image: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-image'),
        renderHTML: (attributes) =>
          typeof attributes.image === 'string' && attributes.image
            ? { 'data-image': attributes.image }
            : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-bookmark]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-bookmark': '' })]
  },
  addNodeView() {
    return ReactNodeViewRenderer(BookmarkView)
  },
})
