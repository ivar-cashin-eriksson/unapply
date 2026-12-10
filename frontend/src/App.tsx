import { Compass } from "lucide-react";
import { lazy, type ComponentType } from "react";
import { Link, Navigate, Route, Routes } from "react-router";

import { Layout } from "@/components/Layout";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Home } from "@/pages/Home";

/** Each side's pages load when first visited, so a visitor only fetches their own side. */
function page<T extends string>(
  load: () => Promise<Record<T, ComponentType>>,
  name: T,
) {
  return lazy(async () => ({ default: (await load())[name] }));
}

const CandidateFlow = page(
  () => import("@/pages/candidate/CandidateFlow"),
  "CandidateFlow",
);
const CandidateHome = page(
  () => import("@/pages/candidate/CandidateFlow"),
  "CandidateHome",
);
const Dashboard = page(
  () => import("@/pages/candidate/Dashboard"),
  "Dashboard",
);
const JobBoard = page(() => import("@/pages/candidate/Jobs"), "JobBoard");
const JobListing = page(() => import("@/pages/candidate/Jobs"), "JobListing");
const Material = page(() => import("@/pages/candidate/Material"), "Material");
const Profile = page(() => import("@/pages/candidate/Profile"), "Profile");
const Questions = page(
  () => import("@/pages/candidate/Questions"),
  "Questions",
);
const Review = page(() => import("@/pages/candidate/Review"), "Review");
const JobAd = page(() => import("@/pages/employer/JobAd"), "JobAd");
const Messages = page(() => import("@/pages/employer/Messages"), "Messages");
const Find = page(() => import("@/pages/employer/Find"), "Find");
const EmployerHome = page(
  () => import("@/pages/employer/JobFlow"),
  "EmployerHome",
);
const JobFlow = page(() => import("@/pages/employer/JobFlow"), "JobFlow");
const Overview = page(() => import("@/pages/employer/Overview"), "Overview");
const Rubric = page(() => import("@/pages/employer/Rubric"), "Rubric");
const Shortlist = page(() => import("@/pages/employer/Shortlist"), "Shortlist");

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
  );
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
  );
}
