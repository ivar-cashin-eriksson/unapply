import { Lock, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { Field } from '@/components/fields'
import { ErrorAlert, PageHeader, Working } from '@/components/states'
import { WhyDisabled } from '@/components/WhyDisabled'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { day } from '@/lib/format'
import { useJob } from '@/pages/employer/context'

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
  const boardChanged =
    validCount &&
    validSalary &&
    (count !== summary.ad.vacancies ||
      closesOn !== (summary.ad.closes_on ?? '') ||
      salaryMax !== (summary.ad.salary_max ?? null) ||
      currency.trim() !== (summary.ad.salary_currency ?? ''))
  const boardFields = {
    vacancies: count,
    closes_on: closesOn || null,
    // Left out while no salary was ever given.
    ...(salaryMax !== null || summary.ad.salary_max != null ? { salary_max: salaryMax } : {}),
    ...(currency.trim() || summary.ad.salary_currency
      ? { salary_currency: currency.trim().toUpperCase() || null }
      : {}),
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
    }
  }

  /** Save only the vacancies and closing date: they show on the job board at once. */
  async function saveBoardFields() {
    setSaving(true)
    setError(null)
    try {
      const base = fixed ? summary.ad : { ad, company: company.trim() || null, title: title.trim() || null }
      await api.setAd(name, { ...base, ...boardFields })
      toast.success(
        `Saved: ${count === 1 ? '1 vacancy' : `${count} vacancies`}, ` +
          (closesOn ? `closing ${day(closesOn)}.` : 'no closing date.'),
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
        {summary.has_rubric && boardChanged && (
          <Button variant="outline" size="sm" disabled={saving} onClick={saveBoardFields}>
            Save vacancies, salary and closing date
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
              (!validSalary && 'Enter the salary as a whole number')
            }
          >
            <Button size="lg" disabled={filled || !ad.trim() || !validCount || !validSalary || busy} onClick={extract}>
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
