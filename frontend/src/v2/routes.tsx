import { Route, Routes } from 'react-router'

import { CandidateShell } from '@/v2/candidate/Shell'
import { Grow } from '@/v2/candidate/Grow'
import { Home } from '@/v2/candidate/Home'
import { JobDetail } from '@/v2/candidate/JobDetail'
import { Jobs } from '@/v2/candidate/Jobs'
import { Profile } from '@/v2/candidate/Profile'
import { Setup } from '@/v2/candidate/Setup'
import { Gallery } from '@/v2/Gallery'
import { SignIn } from '@/v2/SignIn'
import { Start } from '@/v2/Start'

/**
 * The new UI, under /v2 while it grows next to the current app. It uses made-up data
 * only (src/v2/dummy.ts). When it replaces the current app, these routes move to /.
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
      </Route>
      <Route path="*" element={<Start />} />
    </Routes>
  )
}
