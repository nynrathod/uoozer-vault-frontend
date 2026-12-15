export type NoteUiEvent =
  | { type: 'notify'; tone: 'error' | 'info'; message: string }
  | { type: 'note.open'; noteId?: string; label?: string }
  | { type: 'assistant.open'; prompt?: string }
  | { type: 'close-popups' }

type Listener = (event: NoteUiEvent) => void

const listeners = new Set<Listener>()

export const noteUiBus = {
  emit(event: NoteUiEvent) {
    listeners.forEach((listener) => listener(event))
  },
  subscribe(listener: Listener) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
}

/** Closes EVERY open notes popup (slash menu, bubble sub-palettes…).
 *  The notepad tray calls this on every button so a tap on a tray icon
 *  can never leave a stale popup hanging open. */
export function closeNotePopups() {
  noteUiBus.emit({ type: 'close-popups' })
}
