import { useEffect, useRef, useState } from 'react'
import { mergeAttributes, Node } from '@tiptap/core'
import { Download, FileText, X } from 'lucide-react'
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { downloadNoteAsset, isVaultUploadReady, seedNoteAssetUrl, takePendingNoteFile, uploadNoteAsset } from '../../services/notesMedia'
import { noteUiBus } from '../../bus'

function FileBlockView({ node, updateAttributes, selected, deleteNode }: NodeViewProps) {
  const name = String(node.attrs.fileName || 'File')
  const href = typeof node.attrs.href === 'string' ? node.attrs.href : ''
  const size = String(node.attrs.sizeLabel || '')
  const vaultFileId = typeof node.attrs.vaultFileId === 'string' ? (node.attrs.vaultFileId as string) : null
  const vaultVersionId =
    typeof node.attrs.vaultVersionId === 'string' ? (node.attrs.vaultVersionId as string) : null
  const abortRef = useRef<AbortController | null>(null)
  const [upload, setUpload] = useState<{ progress: number } | null>(null)

  /* Claim a pending file left by the /file command, then run it through
     the vault's zero-knowledge engine — a note attachment is a REAL vault
     file, stored and served by the very same pipeline. */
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
    setUpload({ progress: 0 })
    const finish = async () => {
      try {
        if (isVaultUploadReady()) {
          const handle = await uploadNoteAsset(file, {
            signal: controller.signal,
            onProgress: (fraction) => {
              setUpload((current) =>
                current ? { progress: Math.max(2, Math.round(fraction * 100)) } : current
              )
            },
          })
          if (handle) {
            seedNoteAssetUrl(handle.fileId, handle.versionId, URL.createObjectURL(file))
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
        // Signed out: nothing to attach yet — the card stays as a quiet
        // reference the engine will fill once the vault is unlocked.
        updateAttributes({ pendingUploadId: null })
        setUpload(null)
        noteUiBus.emit({
          type: 'notify',
          tone: 'error',
          message: 'Sign in and unlock the vault to attach files — they upload as encrypted vault files.',
        })
      } catch (error) {
        if (!controller.signal.aborted) {
          noteUiBus.emit({
            type: 'notify',
            tone: 'error',
            message: error instanceof Error ? error.message : 'That file could not be uploaded.',
          })
        }
        setUpload(null)
        deleteNode()
      } finally {
        abortRef.current = null
      }
    }
    void finish()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot claim on mount
  }, [])

  const download = async () => {
    if (href) {
      const link = document.createElement('a')
      link.href = href
      link.download = name
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      return
    }
    if (vaultFileId) {
      const ok = await downloadNoteAsset(vaultFileId, name, vaultVersionId)
      if (!ok) {
        noteUiBus.emit({
          type: 'notify',
          tone: 'error',
          message: 'Unlock the vault to download this attachment.',
        })
      }
    }
  }

  const canDownload = Boolean(href || vaultFileId)

  return (
    <NodeViewWrapper
      className="note-file"
      data-downloadable={canDownload ? 'true' : 'false'}
      data-selected={selected ? 'true' : 'false'}
      data-uploading={upload ? 'true' : 'false'}
    >
      <span className="note-file-icon" aria-hidden="true">
        <FileText className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="note-file-name">{name}</span>
        <span className="note-file-meta">
          {upload
            ? 'Encrypting and uploading'
            : canDownload
              ? size || 'Encrypted vault file'
              : `${size || 'Attached'} · unlock the vault to download`}
        </span>
      </span>
      {upload ? (
        <button
          type="button"
          className="note-file-cancel"
          aria-label="Cancel upload"
          title="Cancel upload"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            abortRef.current?.abort()
          }}
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      ) : (
        <button
          type="button"
          className="note-file-download"
          title={canDownload ? `Download ${name}` : 'Nothing to download yet'}
          aria-label={`Download ${name}`}
          disabled={!canDownload}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            void download()
          }}
        >
          <Download className="h-4 w-4" strokeWidth={1.75} />
        </button>
      )}
      {upload && (
        <i
          className="note-file-upbar"
          aria-hidden="true"
          style={{ width: `${Math.max(4, upload.progress)}%` }}
        />
      )}
    </NodeViewWrapper>
  )
}

export const FileBlock = Node.create({
  name: 'fileBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      fileName: { default: '' },
      sizeLabel: { default: '' },
      mime: { default: '' },
      vaultFileId: { default: null },
      vaultVersionId: { default: null },
      pendingUploadId: { default: null },
      href: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-href'),
        renderHTML: (attributes) =>
          typeof attributes.href === 'string' && attributes.href
            ? { 'data-href': attributes.href }
            : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-file-block]' }]
  },
  renderHTML({ HTMLAttributes, node }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-file-block': '', class: 'note-file' }),
      node.attrs.fileName,
    ]
  },
  addNodeView() {
    return ReactNodeViewRenderer(FileBlockView)
  },
})
