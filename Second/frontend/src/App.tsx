import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { LoginPage } from './pages/auth/LoginPage.js';
import { Navbar } from './components/layout/Navbar.js';
import { FacultyDashboard } from './pages/faculty/FacultyDashboard.js';
import { HodDashboard } from './pages/hod/HodDashboard.js';
import { AdminDashboard } from './pages/admin/AdminDashboard.js';
import { UserManagementPage } from './pages/admin/UserManagementPage.js';
import { StudentDashboard } from './pages/student/StudentDashboard.js';
import { FacultySchemeListPage, TeachingSchemeFormPage } from './pages/faculty/TeachingSchemePages.js';
import { HodReviewQueuePage } from './pages/hod/HodReviewQueuePage.js';
import { AcademicSetupPage } from './pages/admin/AcademicSetupPage.js';
import { DocumentLibraryPage } from './pages/documents/DocumentLibraryPage.js';
import { Role } from './types/index.js';

const ProtectedRoute: React.FC<{
  allowedRoles?: Role[];
  requireHod?: boolean;
  children: React.ReactNode;
}> = ({ allowedRoles, requireHod = false, children }) => {
  const { user, token, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600"></div>
      </div>
    );
  }

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    // Redirect to their own dashboard
    if (user.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
    if (user.role === 'FACULTY' && user.isHod) return <Navigate to="/hod/dashboard" replace />;
    if (user.role === 'STUDENT') return <Navigate to="/student/dashboard" replace />;
    return <Navigate to="/faculty/dashboard" replace />;
  }
  if (requireHod && !user.isHod) return <Navigate to="/faculty/dashboard" replace />;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1">{children}</main>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Faculty Routes */}
          <Route
            path="/faculty/dashboard"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/schemes"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultySchemeListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/schemes/new"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <TeachingSchemeFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/schemes/:schemeId/edit"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <TeachingSchemeFormPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/schemes/:schemeId"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <TeachingSchemeFormPage />
              </ProtectedRoute>
            }
          />

          {/* HOD Routes */}
          <Route
            path="/hod/dashboard"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']} requireHod>
                <HodDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hod/review-queue"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']} requireHod>
                <HodReviewQueuePage />
              </ProtectedRoute>
            }
          />

          {/* Admin Routes */}
          <Route
            path="/admin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <UserManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/academics"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AcademicSetupPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hod/academics"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']} requireHod>
                <AcademicSetupPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/dashboard"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/documents"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY', 'STUDENT']}>
                <DocumentLibraryPage />
              </ProtectedRoute>
            }
          />

          {/* Root redirect */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
