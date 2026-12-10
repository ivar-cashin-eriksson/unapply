import { Compass } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'

import { Layout } from '@/components/Layout'
import { EmptyState, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { CandidateFlow, CandidateHome } from '@/pages/candidate/CandidateFlow'
import { Dashboard } from '@/pages/candidate/Dashboard'
import { JobBoard, JobListing } from '@/pages/candidate/Jobs'
import { Material } from '@/pages/candidate/Material'
import { Profile } from '@/pages/candidate/Profile'
import { Questions } from '@/pages/candidate/Questions'
import { Review } from '@/pages/candidate/Review'
import { Home } from '@/pages/Home'
import { JobAd } from '@/pages/employer/JobAd'
import { Messages } from '@/pages/employer/Messages'
import { Find } from '@/pages/employer/Find'
import { EmployerHome, JobFlow } from '@/pages/employer/JobFlow'
import { Overview } from '@/pages/employer/Overview'
import { Rubric } from '@/pages/employer/Rubric'
import { Shortlist } from '@/pages/employer/Shortlist'

// The new UI, being built next to the current one (see src/v2/routes.tsx).
const V2Routes = lazy(() => import('@/v2/routes').then((m) => ({ default: m.V2Routes })))

/** The app's pages. A data router around it (browser, or in memory in tests) is needed. */
export function AppRoutes() {
  return (
    <TooltipProvider>
      <Routes>
        <Route
          path="v2/*"
          element={
            <Suspense fallback={<Loading />}>
              <V2Routes />
            </Suspense>
          }
        />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        {/* Each side is its own app, with its own header and account. */}
        <Route path="candidates" element={<Layout side="candidate" />}>
          <Route index element={<CandidateHome />} />
          <Route path=":name" element={<CandidateFlow />}>
            <Route index element={<Navigate to="material" replace />} />
            <Route path="material" element={<Material />} />
            <Route path="review" element={<Review />} />
            <Route path="questions" element={<Questions />} />
            <Route path="profile" element={<Profile />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="jobs">
              <Route index element={<JobBoard />} />
              <Route path=":job" element={<JobListing />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="jobs" element={<Layout side="employer" />}>
          <Route index element={<EmployerHome />} />
          <Route path="messages" element={<Messages />} />
          <Route path=":name" element={<JobFlow />}>
            <Route index element={<Navigate to="ad" replace />} />
            <Route path="ad" element={<JobAd />} />
            <Route path="rubric" element={<Rubric />} />
            <Route path="find" element={<Find />} />
            <Route path="shortlist" element={<Shortlist />} />
            <Route path="overview" element={<Overview />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </TooltipProvider>
  )
}

function NotFound() {
  return (
    <EmptyState
      icon={Compass}
      title="There's nothing here"
      action={
        <Button asChild>
          <Link to="/">Go to the start</Link>
        </Button>
      }
    />
  )
}
