import { Briefcase, Loader2 } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'

import { ErrorAlert, Loading } from '@/components/states'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { api, describeError } from '@/lib/api'
import { useResource } from '@/lib/useResource'

/** The button that closes a job for good, asking who was hired. */
export function FillJob({ job, onFilled }: { job: string; onFilled: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Briefcase aria-hidden /> Mark as filled
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        {/* Mounted only while open, so the list of revealed candidates is current. */}
        <FillForm job={job} onFilled={onFilled} close={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function FillForm({ job, onFilled, close }: { job: string; onFilled: () => Promise<void>; close: () => void }) {
  const state = useResource(() => api.fillState(job), job)
  const [hired, setHired] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const id = useId()

  async function fill() {
    setBusy(true)
    try {
      await api.fillJob(job, hired)
      toast.success('The position is filled.')
      close()
      await onFilled()
    } catch (e) {
      toast.error(describeError(e))
      setBusy(false)
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Who did you hire?</AlertDialogTitle>
        <AlertDialogDescription>
          This closes the position for good. Everyone else connected will see that it has been filled. It can&apos;t be
          undone.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {state.error ? (
        <ErrorAlert error={state.error} title="Couldn't load the candidates" />
      ) : !state.data ? (
        <Loading label="Loading the candidates" />
      ) : state.data.candidates.length ? (
        <ul className="space-y-2" aria-label="Revealed candidates">
          {state.data.candidates.map((c) => (
            <li key={c.profile_id} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={`${id}-${c.profile_id}`}
                checked={hired.includes(c.profile_id)}
                onCheckedChange={(on) =>
                  setHired(on ? [...hired, c.profile_id] : hired.filter((x) => x !== c.profile_id))
                }
              />
              <label htmlFor={`${id}-${c.profile_id}`}>{c.name}</label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Reveal the candidate you hired first.</p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button disabled={!hired.length || busy} onClick={fill}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Close the position
        </Button>
      </AlertDialogFooter>
    </>
  )
}
