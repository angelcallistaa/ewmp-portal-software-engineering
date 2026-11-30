import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './lib/app.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import { LecturerDashboard, MyEwmp, LecturerSummary, LecturerFeedback } from './pages/lecturer.jsx';
import { ReviewOverview, ReviewQueue, ReviewSubmission, LecturerYearView, FeedbackDue } from './pages/review.jsx';
import { RulesPage, DeadlinesPage, UsersPage, ProfilePage } from './pages/admin.jsx';

function Routed() {
  const { user, meta, ready, ay } = useApp();
  if (!ready) return null;
  if (!user) return <Login />;
  if (!meta || !ay) return null;
  const role = user.role;
  return (
    <Layout>
      <Routes>
        {role === 'lecturer' && <>
          <Route path="/" element={<LecturerDashboard />} />
          <Route path="/my-ewmp" element={<MyEwmp />} />
          <Route path="/summary" element={<LecturerSummary />} />
          <Route path="/feedback" element={<LecturerFeedback />} />
        </>}
        {(role === 'head' || role === 'admin') && <>
          <Route path="/" element={<ReviewOverview />} />
          <Route path="/review" element={<ReviewQueue />} />
          <Route path="/review/:id" element={<ReviewSubmission />} />
          <Route path="/lecturers/:id" element={<LecturerYearView />} />
          <Route path="/feedback-due" element={<FeedbackDue />} />
        </>}
        {role === 'admin' && <>
          <Route path="/rules" element={<RulesPage />} />
          <Route path="/deadlines" element={<DeadlinesPage />} />
          <Route path="/users" element={<UsersPage />} />
        </>}
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider><Routed /></AppProvider>
    </BrowserRouter>
  );
}
