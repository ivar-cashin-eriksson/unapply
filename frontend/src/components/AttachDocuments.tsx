import { FileText, Paperclip, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { api, describeError } from '@/lib/api'
import { ACCEPTED, checkFiles } from '@/lib/files'

interface Props {
  /** The candidate whose material the files go to. */
  name: string
  /** File names attached so far, not yet saved. */
  documents: string[]
  onChange: (documents: string[]) => void
  /** What the documents back, for screen readers: "Best thesis award". */
  what: string
  /** Called after an upload, so the candidate's material list is current. */
  onUploaded?: () => Promise<void> | void
  disabled?: boolean
  /** Only list the files: nothing can be attached or detached, as in the demo. */
  fixed?: boolean
}

/**
 * Attach supporting documents to an entry in the review: a certificate, a
 * diploma, a reference. Each file is uploaded to the candidate's material right
 * away and becomes evidence for the entry when the review is saved.
 */
export function AttachDocuments({ name, documents, onChange, what, onUploaded, disabled, fixed }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const hint = useId()
  const [uploading, setUploading] = useState(false)

  async function take(list: FileList | null) {
    const { ok, refused } = checkFiles(Array.from(list ?? []))
    refused.forEach((m) => toast.error(m))
    if (!ok.length) return
    setUploading(true)
    try {
      await api.upload(name, ok)
      onChange([...new Set([...documents, ...ok.map((f) => f.name)])])
      await onUploaded?.()
    } catch (e) {
      toast.error(describeError(e))
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="space-y-2">
      {documents.length > 0 && (
        <ul aria-label={`Documents for ${what}`} className="flex flex-wrap gap-2">
          {documents.map((d) => (
            <li
              key={d}
              className={`inline-flex items-center gap-1.5 rounded-full border bg-muted/50 py-0.5 pl-2.5 text-xs ${fixed ? 'pr-2.5' : 'pr-1'}`}
            >
              <FileText className="size-3.5 text-muted-foreground" aria-hidden />
              {d}
              {!fixed && (
                <button
                  type="button"
                  aria-label={`Detach ${d}`}
                  disabled={disabled}
                  onClick={() => onChange(documents.filter((x) => x !== d))}
                  className="rounded-full p-0.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <X className="size-3" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!fixed && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-describedby={hint}
              disabled={disabled || uploading}
              onClick={() => input.current?.click()}
            >
              <Paperclip aria-hidden /> {uploading ? 'Uploading…' : 'Attach a document'}
            </Button>
            <span id={hint} className="text-xs text-muted-foreground">
              A certificate, diploma or reference that backs it. It's added to your material too.
            </span>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={ACCEPTED.join(',')}
            aria-label={`Attach documents to ${what}`}
            onChange={(e) => take(e.target.files)}
          />
        </>
      )}
    </div>
  )
}
