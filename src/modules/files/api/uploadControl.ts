
export interface UploadControl {
  /** The live transport controller of the in-flight attempt, when one runs. */
  controller: AbortController | null
  /** Re-runs the whole upload task for this row (retry / resume). */
  restart: () => void
}

const controls = new Map<string, UploadControl>()

export function registerUploadControl(uploadId: string, control: UploadControl): void {
  controls.set(uploadId, control)
}

export function setUploadController(uploadId: string, controller: AbortController | null): void {
  const control = controls.get(uploadId)
  if (control) control.controller = controller
}

export function getUploadControl(uploadId: string): UploadControl | undefined {
  return controls.get(uploadId)
}

export function removeUploadControl(uploadId: string): void {
  controls.delete(uploadId)
}

/** True when an abort actually reached a live transport. */
export function abortUpload(uploadId: string): boolean {
  const control = controls.get(uploadId)
  if (!control?.controller || control.controller.signal.aborted) return false
  control.controller.abort()
  return true
}

export function abortAllUploads(): void {
  for (const control of controls.values()) {
    if (control.controller && !control.controller.signal.aborted) control.controller.abort()
  }
}
