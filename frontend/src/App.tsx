import { Compass } from 'lucide-react'
import { lazy } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'

import { Layout } from '@/components/Layout'
import { EmptyState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Home } from '@/pages/Home'

// The candidate and employer pages load when first visited, not with the start page.
const CandidateFlow = lazy(() => import('@/pages/candidate/CandidateFlow').then((m) => ({ default: m.CandidateFlow })))
const CandidateHome = lazy(() => import('@/pages/candidate/CandidateFlow').then((m) => ({ default: m.CandidateHome })))
const Dashboard = lazy(() => import('@/pages/candidate/Dashboard').then((m) => ({ default: m.Dashboard })))
const JobBoard = lazy(() => import('@/pages/candidate/Jobs').then((m) => ({ default: m.JobBoard })))
const JobListing = lazy(() => import('@/pages/candidate/Jobs').then((m) => ({ default: m.JobListing })))
const Material = lazy(() => import('@/pages/candidate/Material').then((m) => ({ default: m.Material })))
const Profile = lazy(() => import('@/pages/candidate/Profile').then((m) => ({ default: m.Profile })))
const Questions = lazy(() => import('@/pages/candidate/Questions').then((m) => ({ default: m.Questions })))
const Review = lazy(() => import('@/pages/candidate/Review').then((m) => ({ default: m.Review })))
const JobAd = lazy(() => import('@/pages/employer/JobAd').then((m) => ({ default: m.JobAd })))
const Messages = lazy(() => import('@/pages/employer/Messages').then((m) => ({ default: m.Messages })))
const Find = lazy(() => import('@/pages/employer/Find').then((m) => ({ default: m.Find })))
const EmployerHome = lazy(() => import('@/pages/employer/JobFlow').then((m) => ({ default: m.EmployerHome })))
const JobFlow = lazy(() => import('@/pages/employer/JobFlow').then((m) => ({ default: m.JobFlow })))
const Overview = lazy(() => import('@/pages/employer/Overview').then((m) => ({ default: m.Overview })))
const Rubric = lazy(() => import('@/pages/employer/Rubric').then((m) => ({ default: m.Rubric })))
const Shortlist = lazy(() => import('@/pages/employer/Shortlist').then((m) => ({ default: m.Shortlist })))

/** The app's pages. A data router around it (browser, or in memory in tests) is needed. */
export function AppRoutes() {
  return (
    <TooltipProvider>
      <Routes>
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
