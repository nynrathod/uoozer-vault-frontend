import { useEffect, useRef, useState } from 'react'
import { mergeAttributes, Node } from '@tiptap/core'
import { Pause, Play, X } from 'lucide-react'
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import {
  isVaultUploadReady,
  resolveNoteAssetUrl,
  seedNoteAssetUrl,
  takePendingNoteFile,
  uploadNoteAsset,
} from '../../services/notesMedia'
import { noteUiBus } from '../../bus'

function formatElapsed(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function AudioBlockView({ node, updateAttributes, selected, deleteNode }: NodeViewProps) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null)
  const [assetUrl, setAssetUrl] = useState<string | null>(null)
  const src = String(node.attrs.src ?? '')
  const title = String(node.attrs.title ?? 'Audio')
  const duration = String(node.attrs.duration ?? '')
  const vaultFileId = typeof node.attrs.vaultFileId === 'string' ? (node.attrs.vaultFileId as string) : null
  const vaultVersionId =
    typeof node.attrs.vaultVersionId === 'string' ? (node.attrs.vaultVersionId as string) : null
  const displaySrc = src || assetUrl

  /* Claim a pending file left by the /audio command, then run it through
     the vault's zero-knowledge engine (same one engine as every upload). */
  useEffect(() => {
    const pendingId = typeof node.attrs.pendingUploadId === 'string' ? node.attrs.pendingUploadId : null
    if (!pendingId || upload) return
    const file = takePendingNoteFile(pendingId)
    if (!file) {
      try {
        updateAttributes({ pendingUploadId: null })
      } catch {
        /* node view gone (note switched) */
      }
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setUpload({ name: file.name, progress: 0 })
    const finish = async () => {
      try {
        if (isVaultUploadReady()) {
          const handle = await uploadNoteAsset(file, {
            signal: controller.signal,
            onProgress: (fraction) => {
              setUpload((current) =>
                current
                  ? { name: current.name, progress: Math.max(2, Math.round(fraction * 100)) }
                  : current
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
            })
            setUpload(null)
            abortRef.current = null
            return
          }
        }
        // Signed out: session-only object URL (as before).
        updateAttributes({ src: URL.createObjectURL(file), pendingUploadId: null })
        setUpload(null)
      } catch (error) {
        if (!controller.signal.aborted) {
          noteUiBus.emit({
            type: 'notify',
            tone: 'error',
            message: error instanceof Error ? error.message : 'That audio could not be uploaded.',
          })
        }
        setUpload(null)
        if (!displaySrc) deleteNode()
      } finally {
        abortRef.current = null
      }
    }
    void finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot claim on mount
  }, [])

  /* Vault-backed src: decrypt once, render. */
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

  const toggle = () => {
    const audio = audioRef.current
    if (!audio || !displaySrc) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }

  return (
    <NodeViewWrapper
      className={`note-audio ${playing ? 'is-playing' : ''}`}
      data-selected={selected ? 'true' : 'false'}
    >
      {upload ? (
        <>
          <span className="note-audio-upname" title={upload.name}>
            {upload.name}
          </span>
          <span className="note-audio-upstatus">Encrypting and uploading</span>
          <button
            type="button"
            className="note-audio-upcancel"
            aria-label="Cancel upload"
            title="Cancel upload"
            contentEditable={false}
            onClick={() => abortRef.current?.abort()}
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <i className="note-audio-upbar" aria-hidden="true" style={{ width: `${Math.max(4, upload.progress)}%` }} />
        </>
      ) : (
        <>
          {displaySrc && (
            <audio
              ref={audioRef}
              src={displaySrc}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false)
                setElapsed(0)
              }}
              onTimeUpdate={(event) => setElapsed(event.currentTarget.currentTime)}
            />
          )}
          <button
            type="button"
            className="note-audio-play"
            onClick={toggle}
            contentEditable={false}
            aria-label={playing ? 'Pause audio' : 'Play audio'}
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
          </button>
          <span className="note-audio-wave" aria-hidden="true">
            {Array.from({ length: 24 }, (_, index) => (
              <span key={index} />
            ))}
          </span>
          <span className="note-audio-time">
            {formatElapsed(elapsed)}
            {duration ? ` / ${duration}` : ''}
          </span>
          <span className="text-muted-foreground hidden truncate text-[12px] sm:block" title={title}>
            {title}
          </span>
        </>
      )}
    </NodeViewWrapper>
  )
}

export const AudioBlock = Node.create({
  name: 'audioBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      title: { default: '' },
      duration: { default: '' },
      src: { default: '' },
      vaultFileId: { default: null },
      vaultVersionId: { default: null },
      pendingUploadId: { default: null },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-audio-block]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-audio-block': '', class: 'note-audio' })]
  },
  addNodeView() {
    return ReactNodeViewRenderer(AudioBlockView)
  },
})
