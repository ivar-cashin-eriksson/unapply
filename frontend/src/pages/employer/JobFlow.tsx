import {
  ArrowRight,
  Briefcase,
  Building2,
  LogIn,
  PlayCircle,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Outlet, useParams } from "react-router";

import { DemoButton } from "@/components/DemoButton";
import { StartPage, type StartItem } from "@/components/StartPage";
import {
  EmptyState,
  ErrorAlert,
  Loading,
  PageHeader,
} from "@/components/states";
import { Steps } from "@/components/Steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { closing, today } from "@/lib/format";
import { useResource } from "@/lib/useResource";
import type { JobContext } from "@/pages/employer/context";

/** The employer side's start: your company's jobs once signed in, else the sign-in. */
export function EmployerHome() {
  const account = useAccount("employer");
  // Keyed by the account, so the list and form start afresh for another company.
  return account ? (
    <EmployerJobs key={account} company={account} />
  ) : (
    <EmployerSignIn />
  );
}

/** A company's jobs for its start page: the open ones first, then the closed and filled ones, badged. */
async function listedJobs(company: string): Promise<StartItem[]> {
  const [jobs, employers] = await Promise.all([
    api.jobs(company),
    api.employers(),
  ]);
  // Job names are unique, so no need to find the company among the accounts.
  const filled = new Set(employers.flatMap((e) => e.filled));
  const closed = Object.assign({}, ...employers.map((e) => e.closed)) as Record<
    string,
    string
  >;
  return [
    ...jobs.filter((name) => !filled.has(name) && !(name in closed)),
    ...jobs
      .filter((name) => name in closed && !filled.has(name))
      .map((name) => ({ name, badge: closing(closed[name]) })),
    ...jobs
      .filter((name) => filled.has(name))
      .map((name) => ({ name, badge: "Filled" })),
  ];
}

/** The signed-in company's jobs: open one, create one or try the demos. */
function EmployerJobs({ company }: { company: string }) {
  return (
    <StartPage
      title="Your jobs"
      intro={`The jobs of ${company}. Paste your job ad, check the rubric we draft from it, and approve it. Candidates never see the rubric. Then see the anonymised shortlist.`}
      list={() => listedJobs(company)}
      create={(name) => api.createJob(name, "", company)}
      to={(name) => `/jobs/${name}/ad`}
      icon={Briefcase}
      noun="job"
      placeholder="senior-data-scientist"
      empty="Create one on the right, or try the Fjord Grocery demo: it replays a recorded rubric, so it costs nothing."
      demo={<JobDemos company={company} />}
    />
  );
}

/** The demos, for the signed-in company or, before signing in, for Fjord Grocery. */
function JobDemos({ company }: { company?: string }) {
  return (
    <>
      <DemoButton
        create={() => api.createDemoJob(company)}
        to={(n) => `/jobs/${n}/ad`}
        variant="outline"
      >
        <PlayCircle aria-hidden /> Try the Fjord Grocery demo
      </DemoButton>
      <DemoButton
        create={() => api.createShortlistDemo(company)}
        to={(n) => `/jobs/${n}/shortlist`}
        variant="outline"
      >
        <Users aria-hidden /> Try the shortlist demo
      </DemoButton>
    </>
  );
}

/**
 * Sign in as a company: one with jobs here, or a new one by its name.
 *
 * There are no passwords yet; the company only chooses which jobs this browser
 * sees. Jobs made before accounts with no company named are listed too, so they can
 * still be opened.
 */
function EmployerSignIn() {
  const employers = useResource(api.employers, "employers");
  const all = useResource(() => api.jobs(), "jobs");
  const [company, setCompany] = useState("");
  const name = company.trim().replace(/\s+/g, " ");
  const owned = new Set(employers.data?.flatMap((e) => e.jobs));
  const unassigned =
    all.data && employers.data ? all.data.filter((j) => !owned.has(j)) : [];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name) signIn("employer", name);
  }

  return (
    <>
      <PageHeader title="Sign in as an employer" actions={<JobDemos />}>
        Post your jobs, draft a rubric from each ad and see an anonymised,
        explained shortlist. There are no passwords yet: pick your company to
        sign in.
      </PageHeader>
      <div className="grid gap-8 md:grid-cols-[1fr_20rem]">
        <div className="space-y-8">
          <section aria-labelledby="companies" className="space-y-3">
            <h2
              id="companies"
              className="text-sm font-medium text-muted-foreground"
            >
              Your company
            </h2>
            {employers.loading && !employers.data ? (
              <Loading />
            ) : employers.error ? (
              <ErrorAlert
                error={employers.error}
                title="Couldn't load the companies"
              />
            ) : employers.data?.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {employers.data.map((e) => (
                  <li key={e.name}>
                    <button
                      type="button"
                      onClick={() => signIn("employer", e.name)}
                      className="group flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                        <Building2 className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {e.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {e.jobs.length === 1
                            ? "1 job"
                            : `${e.jobs.length} jobs`}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Building2} title="No companies yet">
                Sign in with your company's name on the right, or try the Fjord
                Grocery demo: it replays a recorded rubric, so it costs nothing.
              </EmptyState>
            )}
          </section>
          {unassigned.length > 0 && (
            <section aria-labelledby="unassigned" className="space-y-3">
              <h2
                id="unassigned"
                className="text-sm font-medium text-muted-foreground"
              >
                Jobs without a company
              </h2>
              <p className="text-sm text-muted-foreground">
                Made before accounts, with no company named. Name the company in
                the job ad's form to move a job into that company's account.
              </p>
              <ul className="flex flex-wrap gap-2">
                {unassigned.map((j) => (
                  <li key={j}>
                    <Link
                      to={`/jobs/${j}/ad`}
                      className="block rounded-lg border px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {j}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">New company</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={company}
                  placeholder="Acme ApS"
                  autoComplete="organization"
                  maxLength={200}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={!name} className="w-full">
                <LogIn aria-hidden /> Sign in
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

/** A job's steps: the ad, the rubric, finding candidates, the shortlist, and an overview of the candidates. */
export function JobFlow() {
  const { name = "" } = useParams();
  const summary = useResource(() => api.job(name), name);
  const employer = summary.data?.employer;
  // Opening a job signs this browser in as its company: there are no passwords yet.
  useEffect(() => {
    if (employer) signIn("employer", employer);
  }, [employer]);
  if (!summary.data) {
    return summary.error ? (
      <ErrorAlert error={summary.error} title={`Couldn't open ${name}`} />
    ) : (
      <Loading />
    );
  }
  const s = summary.data;
  const steps = [
    { to: "ad", label: "Job ad", done: s.has_rubric },
    { to: "rubric", label: "Rubric", done: s.approved, locked: !s.has_rubric },
    { to: "find", label: "Find", done: false, locked: !s.approved },
    { to: "shortlist", label: "Shortlist", done: false, locked: !s.approved },
    { to: "overview", label: "Overview", done: false, locked: !s.approved },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Briefcase className="size-4" aria-hidden />
        <span className="font-medium text-foreground">
          {s.ad.title && s.ad.company
            ? `${s.ad.title} · ${s.ad.company}`
            : name}
        </span>
        {s.demo && (
          <Badge variant="secondary" title="Replays recorded answers: free">
            Demo
          </Badge>
        )}
        {s.filled_at && <Badge variant="secondary">Filled</Badge>}
        {!s.filled_at && s.ad.closes_on && s.ad.closes_on < today() && (
          <Link
            to={`/jobs/${name}/ad`}
            title="No one new can connect. Move the closing date to reopen it."
          >
            <Badge variant="secondary">{closing(s.ad.closes_on)}</Badge>
          </Link>
        )}
      </div>
      <Steps steps={steps} label="Job steps" />
      <Outlet
        context={
          { name, summary: s, refresh: summary.reload } satisfies JobContext
        }
      />
    </>
  );
}
