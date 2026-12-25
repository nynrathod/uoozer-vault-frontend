
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { mergeAttributes, Node as TiptapNode } from '@tiptap/core'
import { AlignCenter, AlignLeft, AlignRight, Download, RefreshCw, Trash2, X } from 'lucide-react'
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { NOTE_IMAGE_BYTE_LIMIT } from '../../constants'
import { noteUiBus } from '../../bus'
import { normalizeGiphy, UNSPLASH_PICKS } from '../../data/mediaStock'
import { sheetBelow } from '../../editor/popupPosition'
import {
  isVaultUploadReady,
  resolveNoteAssetUrl,
  seedNoteAssetUrl,
  takePendingNoteFile,
  uploadNoteAsset,
} from '../../services/notesMedia'

type PickerTab = 'upload' | 'link' | 'unsplash' | 'giphy'

const MIN_IMAGE_WIDTH = 48
const PICKER_TABS: { id: PickerTab; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'link', label: 'Link' },
  { id: 'unsplash', label: 'Unsplash' },
  { id: 'giphy', label: 'GIPHY' },
]

function ImageGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="1.6" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  )
}

function UnsplashGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M9 4h6v4h4v5h-4v7H9v-7H5V8h4V4z" />
    </svg>
  )
}

function GiphyGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 3h12l4 4v14H4V3zm2 2v14h12V8.5L14.5 5H6z" />
    </svg>
  )
}

function MediaImageView({ node, updateAttributes, selected, deleteNode }: NodeViewProps) {
  const isPhoneSheet = useMediaQuery('(max-width: 639px)')
  const src = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const align = String(node.attrs.align ?? 'left')
  const storedWidth = typeof node.attrs.width === 'number' ? (node.attrs.width as number) : null
  const vaultFileId = typeof node.attrs.vaultFileId === 'string' ? (node.attrs.vaultFileId as string) : null
  const vaultVersionId =
    typeof node.attrs.vaultVersionId === 'string' ? (node.attrs.vaultVersionId as string) : null

  const hasImage = Boolean(src) || Boolean(vaultFileId)

  /* The picker opens ONCE, and only when the block was JUST inserted — a
     fresh insert arrives node-selected; a block loaded from a saved
     document does not, so reloading an old note never pops anything.
     Closing is final: the quiet “Add an image” pill stays, Escape removes
     the block entirely. */
  const [pickerOpen, setPickerOpen] = useState(() => !hasImage && Boolean(selected))
  const [pickerTab, setPickerTab] = useState<PickerTab>('upload')
  const [linkDraft, setLinkDraft] = useState('')
  const [giphyDraft, setGiphyDraft] = useState('')
  const [stockQuery, setStockQuery] = useState('')
  const [linkError, setLinkError] = useState(false)
  const [liveWidth, setLiveWidth] = useState<number | null>(null)
  /* Vault upload (the one engine, in-block progress + cancel) and the
     drag-over state of the empty pill. `status` overrides the bar's label
     while a remote pick (Unsplash/GIPHY) is still being fetched. */
  const [upload, setUpload] = useState<{ name: string; progress: number; status?: string } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [assetUrl, setAssetUrl] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const pickerRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [sheet, setSheet] = useState<{ top: number; maxHeight: number } | null>(null)
  const dragRef = useRef<{
    startWidth: number
    startX: number
    sign: number
    moved: boolean
  } | null>(null)

  /* Close the picker on outside interaction; Escape REMOVES the empty
     image block (nothing is mandatory). */
  useEffect(() => {
    if (!pickerOpen) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (pickerRef.current && !pickerRef.current.contains(target)) setPickerOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPickerOpen(false)
        if (!hasImage) deleteNode()
      }
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [pickerOpen, hasImage, deleteNode])

  /* Phone-sized sheets anchor to the pill/frame in VIEWPORT space: the sheet
     opens exactly below it and flips above it near the bottom edge. */
  useLayoutEffect(() => {
    if (!pickerOpen || !isPhoneSheet) {
      setSheet(null)
      return
    }
    const anchor = pickerRef.current?.parentElement
    setSheet(sheetBelow(anchor instanceof HTMLElement ? anchor : null))
  }, [pickerOpen, isPhoneSheet])

  /** Runs ONE file through the vault's zero-knowledge upload engine, with
   *  the in-block progress bar and cancel of the Notes-Pickers sheet.
   *  Vault locked / offline → falls back to the device-only inline copy. */
  const ingestFile = async (file: File, altOverride?: string) => {
    setPickerOpen(false)
    setUpload({ name: file.name, progress: 0 })
    const controller = new AbortController()
    abortRef.current = controller
    try {
      if (isVaultUploadReady()) {
        const handle = await uploadNoteAsset(file, {
          signal: controller.signal,
          onProgress: (fraction) => {
            setUpload((current) =>
              current ? { name: current.name, progress: Math.max(2, Math.round(fraction * 100)) } : current
            )
          },
        })
        if (handle) {
          seedNoteAssetUrl(handle.fileId, handle.versionId, URL.createObjectURL(file))
          setAssetUrl(null)
          updateAttributes({
            vaultFileId: handle.fileId,
            vaultVersionId: handle.versionId,
            pendingUploadId: null,
            alt: altOverride || alt || file.name,
          })
          setUpload(null)
          abortRef.current = null
          return
        }
      }
      // Local-only fallback: small images ride along inline so the note
      // still works offline; larger ones are refused with a clear notice.
      if (file.size > NOTE_IMAGE_BYTE_LIMIT) {
        noteUiBus.emit({
          type: 'notify',
          tone: 'error',
          message:
            'Images over 1.5 MB need the vault unlocked — they sync as encrypted files once you sign in.',
        })
        if (!hasImage) deleteNode()
        setUpload(null)
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        updateAttributes({
          src: String(reader.result ?? ''),
          pendingUploadId: null,
          alt: altOverride || alt || file.name,
        })
        setUpload(null)
      }
      reader.onerror = () => {
        setUpload(null)
        noteUiBus.emit({ type: 'notify', tone: 'error', message: 'That image could not be read.' })
      }
      reader.readAsDataURL(file)
    } catch (error) {
      if (controller.signal.aborted) {
        // The user pressed the ✕ — the block quietly returns to its empty
        // pill (or stays, when it already had content).
        if (!hasImage) deleteNode()
      } else {
        noteUiBus.emit({
          type: 'notify',
          tone: 'error',
          message: error instanceof Error ? error.message : 'That image could not be uploaded.',
        })
        if (!hasImage) deleteNode()
      }
      setUpload(null)
    } finally {
      abortRef.current = null
    }
  }

  /* A block inserted by a picker / paste / drop carries `pendingUploadId`:
     claim the file and run the upload. A stale id (note reloaded before
     the claim) clears itself. */
  useEffect(() => {
    const pendingId = typeof node.attrs.pendingUploadId === 'string' ? node.attrs.pendingUploadId : null
    if (!pendingId || upload) return
    const file = takePendingNoteFile(pendingId)
    if (file) {
      void ingestFile(file)
    } else {
      try {
        updateAttributes({ pendingUploadId: null })
      } catch {
        /* node view gone (note switched) */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot claim on mount
  }, [])

  /* Vault-backed src: decrypt once (cached in the engine) and render. */
  useEffect(() => {
    if (src || !vaultFileId || assetUrl) return
    let alive = true
    void resolveNoteAssetUrl(vaultFileId, vaultVersionId).then((url) => {
      if (alive) setAssetUrl(url)
    })
    return () => {
      alive = false
    }
  }, [src, vaultFileId, vaultVersionId, assetUrl])

  const applySource = (next: string, altText?: string) => {
    updateAttributes({ src: next, vaultFileId: null, vaultVersionId: null, alt: altText ?? alt })
    setAssetUrl(null)
    setPickerOpen(false)
    setLinkDraft('')
    setGiphyDraft('')
    setStockQuery('')
    setLinkError(false)
  }

  /** A remote pick (Unsplash photo, GIPHY link) rides the SAME zero-
   *  knowledge engine as an uploaded file: fetch the bytes, wrap them in a
   *  File, hand them to ingestFile — encrypt → chunk → R2, replaceable and
   *  deletable exactly like an upload. Vault closed, offline or a CORS-walled
   *  host falls back to the plain hotlink so the note never breaks. */
  const ingestRemote = async (url: string, fileName: string, altText?: string) => {
    setPickerOpen(false)
    if (!isVaultUploadReady()) {
      applySource(url, altText)
      return
    }
    setUpload({ name: fileName, progress: 0, status: 'Fetching image' })
    try {
      const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!response.ok) throw new Error('fetch failed')
      const blob = await response.blob()
      if (!blob.type.startsWith('image/')) throw new Error('not an image')
      const file = new File([blob], fileName, { type: blob.type })
      setUpload(null)
      await ingestFile(file, altText)
    } catch {
      setUpload(null)
      applySource(url, altText)
    }
  }

  const insertLink = () => {
    const value = linkDraft.trim()
    if (!/^https?:\/\/.+/i.test(value) && !value.startsWith('data:image/')) {
      setLinkError(true)
      return
    }
    applySource(value)
  }

  const insertGiphy = () => {
    const value = giphyDraft.trim()
    const gif = normalizeGiphy(value) || (/^https?:\/\/.+\.(gif)(\?.*)?$/i.test(value) ? value : '')
    if (!gif) {
      setLinkError(true)
      return
    }
    /* GIPHY rides the vault engine when the vault is open — same upload,
       same replace, same end-to-end delete as every other asset. */
    void ingestRemote(gif, 'giphy.gif', 'GIF from GIPHY')
  }

  /* Edge drag: live px width while moving, committed to attrs on release.
     The right edge grows with the pointer; the left edge inverts. */
  const onEdgePointerDown = (sign: number) => (event: React.PointerEvent<HTMLElement>) => {
    const img = imgRef.current
    if (!img || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      startWidth: img.offsetWidth,
      startX: event.clientX,
      sign,
      moved: false,
    }
  }

  const onEdgePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const width = Math.max(
      MIN_IMAGE_WIDTH,
      Math.round(drag.startWidth + drag.sign * (event.clientX - drag.startX))
    )
    drag.moved = true
    setLiveWidth(width)
  }

  const onEdgePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const width = drag.moved
      ? Math.max(
          MIN_IMAGE_WIDTH,
          Math.round(drag.startWidth + drag.sign * (event.clientX - drag.startX))
        )
      : null
    dragRef.current = null
    setLiveWidth(null)
    if (width !== null) updateAttributes({ width })
  }

  const width = liveWidth ?? storedWidth
  const displaySrc = src || assetUrl

  const downloadImage = () => {
    if (!displaySrc) return
    const link = document.createElement('a')
    link.href = displaySrc
    link.download = String(node.attrs.alt || 'image') || 'image'
    link.click()
  }

  const alignClass = align === 'center' ? 'is-center' : align === 'right' ? 'is-right' : ''

  const stockGrid = useMemo(() => {
    const query = stockQuery.trim().toLowerCase()
    if (!query) return UNSPLASH_PICKS.slice(0, 9)
    return UNSPLASH_PICKS.filter((photo) => photo.label.toLowerCase().includes(query)).slice(0, 9)
  }, [stockQuery])

  /* The SAME picker sheet renders for the empty pill AND for Replace —
     one definition, two anchors (below the block either way). */
  const picker = pickerOpen && (
        <div
          className="note-media-picker"
          ref={pickerRef}
          role="dialog"
          aria-label="Add an image"
          style={sheet ? { top: sheet.top, maxHeight: sheet.maxHeight, overflowY: 'auto' } : undefined}
        >
          <div className="note-media-picker-tabs" role="tablist">
            {PICKER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={pickerTab === tab.id}
                className={`note-media-picker-tab${pickerTab === tab.id ? 'is-active' : ''}`}
                onClick={() => {
                  setPickerTab(tab.id)
                  setLinkError(false)
                }}
              >
                {tab.id === 'unsplash' && (
                  <span className="note-media-picker-glyph">
                    <UnsplashGlyph />
                  </span>
                )}
                {tab.id === 'giphy' && (
                  <span className="note-media-picker-glyph">
                    <GiphyGlyph />
                  </span>
                )}
                {tab.label}
              </button>
            ))}
          </div>

          {pickerTab === 'upload' && (
            <div className="note-media-picker-body">
              <button
                type="button"
                className="note-media-picker-primary"
                onClick={() => {
                  const input = document.createElement('input')
                  input.type = 'file'
                  input.accept = 'image/*'
                  input.onchange = () => {
                    const file = input.files?.[0]
                    if (file && file.type.startsWith('image/')) void ingestFile(file)
                  }
                  input.click()
                }}
              >
                Upload file
              </button>
              <p className="note-media-picker-hint is-center">or drop or paste an image</p>
            </div>
          )}

          {pickerTab === 'link' && (
            <div className="note-media-picker-body">
              <input
                className="note-media-picker-input"
                value={linkDraft}
                onChange={(event) => {
                  setLinkDraft(event.target.value)
                  setLinkError(false)
                }}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'Enter') insertLink()
                }}
                placeholder="Paste an image link…"
                aria-label="Image URL"
                spellCheck={false}
                autoFocus
              />
              <button type="button" className="note-media-picker-primary is-cta" onClick={insertLink}>
                Embed image
              </button>
              <p className="note-media-picker-hint is-center">Works with any image on the web</p>
            </div>
          )}

          {pickerTab === 'unsplash' && (
            <div className="note-media-picker-body">
              <input
                className="note-media-picker-input"
                value={stockQuery}
                onChange={(event) => setStockQuery(event.target.value)}
                placeholder="Search photos…"
                aria-label="Search Unsplash photos"
                spellCheck={false}
              />
              <div className="note-media-stock">
                {stockGrid.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    className="note-media-stock-item"
                    title={photo.label}
                    onClick={() => {
                      void ingestRemote(
                        photo.src,
                        `unsplash-${photo.id}.jpg`,
                        photo.label
                      )
                    }}
                  >
                    <img src={photo.thumb} alt={photo.label} loading="lazy" draggable={false} />
                  </button>
                ))}
                {stockGrid.length === 0 && (
                  <p className="note-media-picker-hint">No photos match “{stockQuery}”.</p>
                )}
              </div>
            </div>
          )}

          {pickerTab === 'giphy' && (
            <div className="note-media-picker-body">
              <input
                className="note-media-picker-input"
                value={giphyDraft}
                onChange={(event) => {
                  setGiphyDraft(event.target.value)
                  setLinkError(false)
                }}
                onKeyDown={(event) => {
                  event.stopPropagation()
                  if (event.key === 'Enter') insertGiphy()
                }}
                placeholder="Paste a GIPHY link…"
                aria-label="GIF URL"
                spellCheck={false}
                autoFocus
              />
              <button type="button" className="note-media-picker-primary is-cta" onClick={insertGiphy}>
                Create embed
              </button>
            </div>
          )}

          {linkError && (
            <p className="note-media-picker-error">
              That does not look like a link — try https://…
            </p>
          )}
        </div>
  )

  /* Uploading — the engine is running: quiet bar, name, status, cancel,
     progress line (Notes-Pickers sheet). */
  if (upload) {
    return (
      <NodeViewWrapper className="note-media" contentEditable={false} data-drag-handle>
        <div className="note-media-upload" data-selected={selected ? 'true' : 'false'}>
          <ImageGlyph />
          <span className="note-media-upload-name">{upload.name}</span>
          <span className="note-media-upload-status">{upload.status ?? 'Encrypting and uploading'}</span>
          <button
            type="button"
            className="note-media-upload-cancel"
            aria-label="Cancel upload"
            title="Cancel upload"
            onClick={() => abortRef.current?.abort()}
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
          <i
            className="note-media-upload-bar"
            aria-hidden="true"
            style={{ width: `${Math.max(4, upload.progress)}%` }}
          />
        </div>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper className="note-media" data-drag-handle>
      {hasImage ? (
        <div className="note-media-shell">
          <div className={`note-media-frame ${alignClass} ${selected ? 'is-selected' : ''}`}>
            {displaySrc ? (
              <img
                ref={imgRef}
                src={displaySrc}
                alt={alt}
                className="note-media-image"
                style={width !== null ? { width: `${width}px` } : undefined}
                draggable={false}
              />
            ) : (
              /* Vault asset still decrypting — the frame keeps its size so
                 the note never jumps when the bytes land. */
              <span className="note-media-resolving" role="img" aria-label="Decrypting image">
                <ImageGlyph />
              </span>
            )}
            {displaySrc && (
              <>
                {/*edge resize handles (Notion: drag the image sides) */}
                <i
                  className="note-media-edge is-left"
                  contentEditable={false}
                  aria-label="Resize image (left edge)"
                  onPointerDown={onEdgePointerDown(-1)}
                  onPointerMove={onEdgePointerMove}
                  onPointerUp={onEdgePointerUp}
                />
                <i
                  className="note-media-edge is-right"
                  contentEditable={false}
                  aria-label="Resize image (right edge)"
                  onPointerDown={onEdgePointerDown(1)}
                  onPointerMove={onEdgePointerMove}
                  onPointerUp={onEdgePointerUp}
                />
              </>
            )}
            {/*Notion's floating toolbar: align · replace · download · delete */}
            <div className="note-media-toolbar" contentEditable={false}>
              <button
                type="button"
                title="Align left"
                aria-label="Align left"
                aria-pressed={align === 'left'}
                className={align === 'left' ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateAttributes({ align: 'left' })}
              >
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Align center"
                aria-label="Align center"
                aria-pressed={align === 'center'}
                className={align === 'center' ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateAttributes({ align: 'center' })}
              >
                <AlignCenter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Align right"
                aria-label="Align right"
                aria-pressed={align === 'right'}
                className={align === 'right' ? 'is-active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateAttributes({ align: 'right' })}
              >
                <AlignRight className="h-3.5 w-3.5" />
              </button>
              <span className="note-media-toolbar-sep" aria-hidden="true" />
              <button
                type="button"
                title="Replace image"
                aria-label="Replace image"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setPickerTab('upload')
                  setPickerOpen(true)
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Download"
                aria-label="Download image"
                onMouseDown={(event) => event.preventDefault()}
                onClick={downloadImage}
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Delete image"
                aria-label="Delete image"
                className="is-danger"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => deleteNode()}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {picker}
        </div>
      ) : (
        <div
          className="note-media-empty"
          contentEditable={false}
          onDragEnter={(event) => {
            if (event.dataTransfer?.types?.includes('Files')) {
              event.preventDefault()
              setDragOver(true)
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer?.types?.includes('Files')) {
              event.preventDefault()
              setDragOver(true)
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={() => {
            setDragOver(false)
            /* The editor-level drop handler owns the actual insert (same
               engine, same pipeline); this wrapper only paints the
               “Drop to add image” state. */
          }}
        >
          <button
            type="button"
            className={`note-media-add${dragOver ? ' is-dragover' : ''}`}
            onClick={() => {
              setPickerTab('upload')
              setPickerOpen(true)
            }}
          >
            <ImageGlyph />
            {dragOver ? 'Drop to add image' : 'Add an image'}
          </button>

          {picker}
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const MediaImage = TiptapNode.create({
  name: 'mediaImage',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: '' },
      caption: { default: '' },
      alt: { default: '' },
      align: { default: 'left' },
      vaultFileId: { default: null },
      vaultVersionId: { default: null },
      /* The short-lived handoff id a picker/paste/drop leaves on the fresh
         block; the node view claims the pending file and clears this. */
      pendingUploadId: { default: null },
      width: {
        default: null,
        rendered: false,
        parseHTML: (element) => {
          const raw = element.getAttribute('data-width')
          if (raw === null) return null
          const parsed = Number.parseInt(raw, 10)
          return Number.isFinite(parsed) ? parsed : null
        },
      },
    }
  },
  parseHTML() {
    return [{ tag: 'figure[data-media-image]' }]
  },
  renderHTML({ HTMLAttributes, node }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-media-image': '',
        'data-width': node.attrs.width ?? '',
      }),
    ]
  },
  addNodeView() {
    return ReactNodeViewRenderer(MediaImageView)
  },
})