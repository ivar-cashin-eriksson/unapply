import { Route, Routes } from 'react-router'

import { CandidateShell } from '@/v2/candidate/Shell'
import { Grow } from '@/v2/candidate/Grow'
import { Home } from '@/v2/candidate/Home'
import { JobDetail } from '@/v2/candidate/JobDetail'
import { Jobs } from '@/v2/candidate/Jobs'
import { Profile } from '@/v2/candidate/Profile'
import { Settings } from '@/v2/candidate/Settings'
import { Setup } from '@/v2/candidate/Setup'
import { EmployerCandidate } from '@/v2/employer/Candidate'
import { Company } from '@/v2/employer/Company'
import { EmployerHome } from '@/v2/employer/Home'
import { EmployerJob } from '@/v2/employer/Job'
import { EmployerJobs } from '@/v2/employer/Jobs'
import { EmployerMessages } from '@/v2/employer/Messages'
import { EmployerSetup } from '@/v2/employer/Setup'
import { EmployerShell } from '@/v2/employer/Shell'
import { Gallery } from '@/v2/Gallery'
import { SignIn } from '@/v2/SignIn'
import { Start } from '@/v2/Start'

/**
 * The new UI, under /v2 while it grows next to the current app, on the real API.
 * When it replaces the current app, these routes move to /.
 */
export function V2Routes() {
  return (
    <Routes>
      <Route index element={<Start />} />
      <Route path="components" element={<Gallery />} />
      <Route path="sign-in" element={<SignIn />} />
      <Route path="candidate/setup/:step?" element={<Setup />} />
      <Route path="candidate" element={<CandidateShell />}>
        <Route index element={<Home />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="jobs/:id" element={<JobDetail />} />
        <Route path="grow" element={<Grow />} />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="employer/sign-in" element={<SignIn side="employer" />} />
      <Route path="employer/setup/:step?" element={<EmployerSetup />} />
      <Route path="employer" element={<EmployerShell />}>
        <Route index element={<EmployerHome />} />
        <Route path="jobs" element={<EmployerJobs />} />
        <Route path="jobs/:job" element={<EmployerJob />} />
        <Route path="jobs/:job/candidates/:id" element={<EmployerCandidate />} />
        <Route path="messages" element={<EmployerMessages />} />
        <Route path="company" element={<Company />} />
      </Route>
      <Route path="*" element={<Start />} />
    </Routes>
  )
}
