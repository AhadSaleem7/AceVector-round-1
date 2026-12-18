import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AnalyticsPage } from './pages/admin/AnalyticsPage';
import { CoursesPage } from './pages/admin/CoursesPage';
import { LearnersPage } from './pages/admin/LearnersPage';
import { SourcesPage } from './pages/admin/SourcesPage';
import { AskPage } from './pages/learner/AskPage';
import { CourseViewPage } from './pages/learner/CourseViewPage';
import { LibraryPage } from './pages/learner/LibraryPage';
import { MyCoursesPage } from './pages/learner/MyCoursesPage';
import { MyPerformancePage } from './pages/learner/MyPerformancePage';
import { WebinarDetailPage } from './pages/learner/WebinarDetailPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Navigate to="/library" replace />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/library/:id" element={<WebinarDetailPage />} />
        <Route path="/ask" element={<AskPage />} />
        <Route path="/courses" element={<MyCoursesPage />} />
        <Route path="/courses/:id" element={<CourseViewPage />} />
        <Route path="/performance" element={<MyPerformancePage />} />

        <Route
          path="/admin/sources"
          element={
            <ProtectedRoute requiredRole="admin">
              <SourcesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/courses"
          element={
            <ProtectedRoute requiredRole="admin">
              <CoursesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/learners"
          element={
            <ProtectedRoute requiredRole="admin">
              <LearnersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/analytics"
          element={
            <ProtectedRoute requiredRole="admin">
              <AnalyticsPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/library" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
