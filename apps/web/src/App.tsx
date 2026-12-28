import { Suspense, lazy } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { RequirePerm, Shell } from "./ui";
import { Home, Login } from "./pages/Home";
import { Submit } from "./pages/Submit";
import { Review, SubmissionDetail } from "./pages/Review";
import { ParticipantDetail, Participants } from "./pages/Participants";
import { Loading } from "./ui";
import { DEMO } from "./api";
// Charts are only needed on the analytics pages, so they load on demand.
const Analytics = lazy(() => import("./pages/Analytics").then((m) => ({ default: m.Analytics })));
const ResultDetail = lazy(() => import("./pages/Analytics").then((m) => ({ default: m.ResultDetail })));
import { Audit, Users } from "./pages/Admin";

function DemoOnly() {
  return <div className="card"><h1>Not in the public demo</h1><p>Data submission, review and sign-in run on the full stack (API, database and worker). This demo shows read-only analytics.</p><Link to="/analytics">Open the analytics</Link></div>;
}

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="login" element={<Login />} />
        <Route path="submit" element={DEMO ? <DemoOnly /> : <Submit />} />
        <Route element={<RequirePerm perm="analytics.read" />}>
          <Route path="analytics" element={<Suspense fallback={<Loading />}><Analytics /></Suspense>} />
          <Route path="analytics/results/:id" element={<Suspense fallback={<Loading />}><ResultDetail /></Suspense>} />
        </Route>
        <Route element={<RequirePerm perm="submissions.review" />}>
          <Route path="admin" element={<Review />} />
          <Route path="admin/submissions/:id" element={<SubmissionDetail />} />
        </Route>
        <Route element={<RequirePerm perm="participants.read" />}>
          <Route path="participants" element={<Participants />} />
          <Route path="participants/:id" element={<ParticipantDetail />} />
        </Route>
        <Route element={<RequirePerm perm="audit.read" />}><Route path="audit" element={<Audit />} /></Route>
        <Route element={<RequirePerm perm="users.manage" />}><Route path="users" element={<Users />} /></Route>
        <Route path="*" element={<div className="card"><h1>Page not found</h1><Link to="/">Back to start</Link></div>} />
      </Route>
    </Routes>
  );
}
