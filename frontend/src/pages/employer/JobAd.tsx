import { Lock, Plus, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { Field } from '@/components/fields'
import { ErrorAlert, PageHeader, Working } from '@/components/states'
import { UnsavedGuard } from '@/components/UnsavedGuard'
import { WhyDisabled } from '@/components/WhyDisabled'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { day } from '@/lib/format'
import type { JobLink } from '@/lib/types'
import { useJob } from '@/pages/employer/context'

const MAX_LINKS = 8

/** Whether a row is a link that can be saved: a label and a web address. */
function validLink({ label, url }: JobLink) {
  if (!label.trim()) return false
  try {
    return ['http:', 'https:'].includes(new URL(url.trim()).protocol)
  } catch {
    return false
  }
}

/** The rows filled in, trimmed; rows left empty are dropped. */
function filledLinks(rows: JobLink[]) {
  return rows
    .map((x) => ({ label: x.label.trim(), url: x.url.trim() }))
    .filter((x) => x.label || x.url)
}

/** Step 1: the job ad, and drafting a rubric from it. */
export function JobAd() {
  const { name, summary, refresh } = useJob()
  const navigate = useNavigate()
  const [ad, setAd] = useState(summary.ad.ad)
  const [company, setCompany] = useState(summary.ad.company ?? '')
  const [title, setTitle] = useState(summary.ad.title ?? '')
  const [openings, setOpenings] = useState(String(summary.ad.vacancies))
  const [closesOn, setClosesOn] = useState(summary.ad.closes_on ?? '')
  const [salary, setSalary] = useState(String(summary.ad.salary_max ?? ''))
  const [currency, setCurrency] = useState(summary.ad.salary_currency ?? '')
  const [links, setLinks] = useState<JobLink[]>(summary.ad.links ?? [])
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const fixed = summary.demo
  const filled = Boolean(summary.filled_at)
  const count = Number(openings)
  const validCount = Number.isInteger(count) && count >= 1 && count <= 1000
  // What shows on the job board at once, without drafting the rubric again.
  const salaryMax = salary.trim() ? Number(salary) : null
  const validSalary = salaryMax === null || (Number.isInteger(salaryMax) && salaryMax >= 0)
  const savedLinks = summary.ad.links ?? []
  const newLinks = filledLinks(links)
  const validLinks = newLinks.every(validLink)
  const linksChanged = JSON.stringify(newLinks) !== JSON.stringify(filledLinks(savedLinks))
  const boardEdited =
    linksChanged ||
    count !== summary.ad.vacancies ||
    closesOn !== (summary.ad.closes_on ?? '') ||
    salaryMax !== (summary.ad.salary_max ?? null) ||
    currency.trim() !== (summary.ad.salary_currency ?? '')
  const boardChanged = validCount && validSalary && validLinks && boardEdited
  // Anything typed that isn't stored, valid or not.
  const edited =
    boardEdited ||
    ad !== summary.ad.ad ||
    company.trim() !== (summary.ad.company ?? '').trim() ||
    title.trim() !== (summary.ad.title ?? '').trim()
  const boardFields = {
    vacancies: count,
    closes_on: closesOn || null,
    // Left out while no salary was ever given.
    ...(salaryMax !== null || summary.ad.salary_max != null ? { salary_max: salaryMax } : {}),
    ...(currency.trim() || summary.ad.salary_currency
      ? { salary_currency: currency.trim().toUpperCase() || null }
      : {}),
    ...(newLinks.length || savedLinks.length ? { links: newLinks } : {}),
  }

  async function extract() {
    setBusy(true)
    setError(null)
    try {
      if (!fixed) {
        await api.setAd(name, {
          ad,
          company: company.trim() || null,
          title: title.trim() || null,
          ...boardFields,
        })
      } else if (boardChanged) {
        await api.setAd(name, { ...summary.ad, ...boardFields })
      }
      const result = await api.extractRubric(name)
      const r = result.job.rubric
      toast.success(
        `Rubric drafted: ${r.criteria.length} criteria` +
          (result.dropped.length ? `, ${result.dropped.length} dropped for not quoting the ad.` : '.'),
      )
      await refresh()
      navigate('../rubric')
    } catch (e) {
      setError(e)
      setBusy(false)
      // The ad may have been saved before drafting failed.
      await refresh()
    }
  }

  /** Save only the vacancies and closing date: they show on the job board at once. */
  async function saveBoardFields() {
    setSaving(true)
    setError(null)
    try {
      const base = fixed ? summary.ad : { ad, company: company.trim() || null, title: title.trim() || null }
      const saved = await api.setAd(name, { ...base, ...boardFields })
      // The server may write an address differently, such as with a final "/".
      setLinks(saved.ad.links ?? [])
      toast.success(
        `Saved: ${count === 1 ? '1 vacancy' : `${count} vacancies`}, ` +
          (closesOn ? `closing ${day(closesOn)}` : 'no closing date') +
          (linksChanged ? `, ${newLinks.length === 1 ? '1 link' : `${newLinks.length} links`}.` : '.'),
      )
      await refresh()
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {/* Not while saving or drafting, which stores the fields and goes on. */}
      <UnsavedGuard
        dirty={edited && !busy && !saving}
        what="Your changes"
        side="employer"
        account={summary.employer}
      />
      <PageHeader title="The job ad">
        Paste the ad as you would post it. We draft hard filters and weighted
        criteria from it, each quoting the ad; you edit and approve them next.
      </PageHeader>
      {filled && (
        <p role="status" className="mb-6 rounded-lg border bg-accent/40 px-4 py-3 text-sm">
          <span className="font-medium">The position is filled.</span> The ad can be read, but not changed.
        </p>
      )}
      {fixed && !filled && (
        <Alert className="mb-6" role="note">
          <Lock aria-hidden />
          <AlertTitle>This is the Fjord Grocery demo</AlertTitle>
          <AlertDescription>
            Its ad is fixed, so the recorded rubric fits it. Drafting the rubric costs nothing.
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title" hint="Read from the ad if empty.">
            {(id) => <Input id={id} value={title} disabled={fixed || filled} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Company" hint="Read from the ad if empty.">
            {(id) => <Input id={id} value={company} disabled={fixed || filled} onChange={(e) => setCompany(e.target.value)} />}
          </Field>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Vacancies" hint="How many people you hire for this job. Candidates see it on the job board.">
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={1000}
                step={1}
                value={openings}
                disabled={filled}
                aria-invalid={!validCount}
                className="w-24"
                onChange={(e) => setOpenings(e.target.value)}
              />
            )}
          </Field>
          <Field
            label="Closing date"
            hint="Optional. Candidates see it on the job board and can sort by it; they can still connect after it."
          >
            {(id) => (
              <Input
                id={id}
                type="date"
                value={closesOn}
                disabled={filled}
                className="w-44"
                onChange={(e) => setClosesOn(e.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            label="Highest yearly salary"
            hint="Optional, not shown to candidates. Searches skip those who want more."
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0}
                step={1}
                value={salary}
                disabled={filled}
                aria-invalid={!validSalary}
                className="w-40"
                onChange={(e) => setSalary(e.target.value)}
              />
            )}
          </Field>
          <Field label="Currency" hint="Such as DKK.">
            {(id) => (
              <Input
                id={id}
                value={currency}
                disabled={filled}
                maxLength={3}
                className="w-24"
                onChange={(e) => setCurrency(e.target.value)}
              />
            )}
          </Field>
        </div>
        <LinkFields links={links} disabled={filled} onChange={setLinks} />
        {!validLinks && (
          <p role="alert" className="text-sm text-destructive">
            Each link needs a label and an address starting with http:// or https://.
          </p>
        )}
        {summary.has_rubric && boardChanged && (
          <Button variant="outline" size="sm" disabled={saving} onClick={saveBoardFields}>
            {linksChanged ? 'Save listing changes' : 'Save vacancies, salary and closing date'}
          </Button>
        )}
        <Field label="Ad">
          {(id) => (
            <Textarea
              id={id}
              rows={18}
              value={ad}
              readOnly={fixed || filled}
              placeholder="Paste the job ad here."
              className="font-mono text-sm leading-relaxed"
              onChange={(e) => setAd(e.target.value)}
            />
          )}
        </Field>
        <ErrorAlert error={error} title="Couldn't draft the rubric" />
        <div className="flex flex-wrap items-center gap-3">
          <WhyDisabled
            reason={
              (filled && 'The position is filled') ||
              (!ad.trim() && 'Paste the job ad first') ||
              (!validCount && 'Enter a number of vacancies from 1 to 1000') ||
              (!validSalary && 'Enter the salary as a whole number') ||
              (!validLinks && 'Complete or remove the links')
            }
          >
            <Button size="lg" disabled={filled || !ad.trim() || !validCount || !validSalary || !validLinks || busy} onClick={extract}>
              <Sparkles aria-hidden />
              {summary.has_rubric ? 'Draft the rubric again' : 'Draft the rubric'}
            </Button>
          </WhyDisabled>
          {busy && <Working>Reading the ad. This can take a minute.</Working>}
        </div>
        {summary.has_rubric && !filled && (
          <p className="text-sm text-muted-foreground">
            Drafting again replaces the rubric, unless candidates were matched against it.
          </p>
        )}
      </div>
    </>
  )
}

/** The pages candidates are asked to read, such as about the company or the team. */
function LinkFields({
  links,
  disabled,
  onChange,
}: {
  links: JobLink[]
  disabled: boolean
  onChange: (links: JobLink[]) => void
}) {
  const set = (i: number, change: Partial<JobLink>) =>
    onChange(links.map((x, j) => (j === i ? { ...x, ...change } : x)))
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Links for candidates</legend>
      <p className="text-sm text-muted-foreground">
        Optional. Pages of yours to read before an interview, such as about the team. Candidates see them on the job
        board.
      </p>
      {links.map((x, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={`Link ${i + 1} label`}
            placeholder="About the team"
            maxLength={80}
            value={x.label}
            disabled={disabled}
            className="w-56"
            onChange={(e) => set(i, { label: e.target.value })}
          />
          <Input
            aria-label={`Link ${i + 1} address`}
            type="url"
            placeholder="https://"
            value={x.url}
            disabled={disabled}
            className="min-w-56 flex-1"
            onChange={(e) => set(i, { url: e.target.value })}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove link ${i + 1}`}
            disabled={disabled}
            onClick={() => onChange(links.filter((_, j) => j !== i))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      {links.length < MAX_LINKS && (
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => onChange([...links, { label: '', url: '' }])}>
          <Plus aria-hidden /> Add a link
        </Button>
      )}
    </fieldset>
  )
}
