import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Toaster } from 'react-hot-toast';
import { fetchMe } from './store/slices/authSlice';
import { canOpen, homePath, isOffice, OFFICE_ROLES } from './utils/roles';
import { applyTheme, loadAppSettings } from './pages/shared/ProfileSettingsPage';

// Public Pages
import LandingPage from './pages/public/LandingPage';

// Auth Pages
import LoginPage from './pages/auth/LoginPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import ApplyPage from './pages/public/ApplyPage';
import PolicyPage from './pages/public/PolicyPage';

// Layout
import AppLayout from './components/layout/AppLayout';

// Super Admin Pages
import SuperAdminDashboard from './pages/admin/SuperAdminDashboard';
import SchoolsList from './pages/admin/SchoolsList';
import CreateSchool from './pages/admin/CreateSchool';
import EditSchoolPage from './pages/admin/EditSchoolPage';
import ExploreMapPage from './pages/admin/ExploreMapPage';

// School Admin Pages
import SchoolAdminDashboard from './pages/admin/SchoolAdminDashboard';
import StudentsPage from './pages/admin/StudentsPage';
import StudentPromotionPage from './pages/admin/StudentPromotionPage';
import IDCardPage from './pages/admin/IDCardPage';
import StudentDetail from './pages/admin/StudentDetail';
import AddStudentPage from './pages/admin/AddStudentPage';
import TeachersPage from './pages/admin/TeachersPage';
import AddTeacherPage from './pages/admin/AddTeacherPage';
import ClassesPage from './pages/admin/ClassesPage';
import AttendancePage from './pages/admin/AttendancePage';
import AttendanceReportPage from './pages/admin/AttendanceReportPage';
import FeesPage from './pages/admin/FeesPage';
import FeeCollectionPage from './pages/admin/FeeCollectionPage';
import ExamsPage from './pages/admin/ExamsPage';
import ExamMarksPage from './pages/admin/ExamMarksPage';
import ResultsPage from './pages/admin/ResultsPage';
import HomeworkPage from './pages/admin/HomeworkPage';
import NoticeBoardPage from './pages/admin/NoticeBoardPage';
import TimetablePage from './pages/admin/TimetablePage';
import LeavesPage from './pages/admin/LeavesPage';
import AccountingPage from './pages/admin/AccountingPage';
import ScholarshipsPage from './pages/admin/ScholarshipsPage';
import SchoolSettingsPage from './pages/admin/SchoolSettingsPage';
import ImportStudentsPage from './pages/admin/ImportStudentsPage';
import AdmissionsPage from './pages/admin/AdmissionsPage';
import StaffAttendancePage from './pages/admin/StaffAttendancePage';
import PayrollPage from './pages/admin/PayrollPage';
import LibraryPage from './pages/admin/LibraryPage';
import TransportPage from './pages/admin/TransportPage';
import ActivityLogPage from './pages/admin/ActivityLogPage';
import FrontDeskPage from './pages/admin/FrontDeskPage';
import ScanAttendancePage from './pages/admin/ScanAttendancePage';
import AdmitCardsPage from './pages/admin/AdmitCardsPage';
import FinalReportPage from './pages/admin/FinalReportPage';
import StaffLoginsPage from './pages/admin/StaffLoginsPage';
import SubscriptionPage from './pages/admin/SubscriptionPage';
import BillingPage from './pages/admin/BillingPage';
import OfficeDashboard from './pages/admin/OfficeDashboard';

// Teacher Pages
import TeacherDashboard from './pages/teacher/TeacherDashboard';
import TeacherAttendancePage from './pages/teacher/TeacherAttendancePage';
import TeacherHomeworkPage from './pages/teacher/TeacherHomeworkPage';
import TeacherExamPage from './pages/teacher/TeacherExamPage';
import TeacherTimetablePage from './pages/teacher/TeacherTimetablePage';

// Parent Pages
import ParentDashboard from './pages/parent/ParentDashboard';
import ParentAttendancePage from './pages/parent/ParentAttendancePage';
import ParentHomeworkPage from './pages/parent/ParentHomeworkPage';

// Student Pages
import StudentDashboard from './pages/student/StudentDashboard';
import StudentAttendancePage from './pages/student/StudentAttendancePage';
import StudentHomeworkPage from './pages/student/StudentHomeworkPage';

// Shared
import NoticesPage from './pages/shared/NoticesPage';
import CalendarPage from './pages/shared/CalendarPage';
import {
  FamilyFeesPage, FamilyResultsPage, FamilyTimetablePage, FamilyLeavePage, FamilyServicesPage
} from './pages/shared/FamilyViews';
import HelpdeskPage from './pages/shared/HelpdeskPage';
import NotificationsPage from './pages/shared/NotificationsPage';
import ProfileSettingsPage from './pages/shared/ProfileSettingsPage';
import NotFoundPage from './pages/shared/NotFoundPage';

// ─── Auth Guard ────────────────────────────────────────────────────────────────
const ProtectedRoute = ({ children, roles }) => {
  const { isAuthenticated, user, initialized } = useSelector(s => s.auth);
  const { pathname } = useLocation();
  // Wait for fetchMe to resolve before making routing decisions
  if (isAuthenticated && !initialized) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="spinner" style={{ width: 32, height: 32, borderWidth: 3, margin: '0 auto 12px' }} />
          <p style={{ color: 'var(--gray-500)', fontSize: '0.97rem' }}>Loading...</p>
        </div>
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user?.role)) return <Navigate to="/login" replace />;
  if (!canOpen(user?.role, pathname)) return <Navigate to={homePath(user.role)} replace />;
  return children;
};

// ─── Root route: landing page for guests, dashboard redirect for signed-in users ──
const RootRoute = () => {
  const { isAuthenticated, user } = useSelector(s => s.auth);
  if (!isAuthenticated) return <LandingPage />;
  return <Navigate to={homePath(user?.role)} replace />;
};

// Office staff use the same addresses as the admin, with their own simpler pages
const ByRole = ({ admin, office }) => (isOffice(useSelector(s => s.auth.user?.role)) ? office : admin);

export default function App() {
  const dispatch = useDispatch();
  const { isAuthenticated, user } = useSelector(s => s.auth);

  // Apply default theme on startup (before user loads)
  useEffect(() => {
    applyTheme(loadAppSettings());
  }, []);

  // Re-apply user-specific theme once user is known
  useEffect(() => {
    if (user?._id) {
      applyTheme(loadAppSettings(user._id));
    }
  }, [user?._id]);

  useEffect(() => {
    if (isAuthenticated) dispatch(fetchMe());
  }, [dispatch, isAuthenticated]);

  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: { fontFamily: 'Inter, sans-serif', fontSize: '0.97rem' },
          success: { iconTheme: { primary: '#16a34a', secondary: '#fff' } },
          error:   { iconTheme: { primary: '#dc2626', secondary: '#fff' } },
        }}
      />
      <Routes>
        {/* Public */}
        <Route path="/login"           element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/apply/:code"    element={<ApplyPage />} />
        {['privacy', 'terms', 'refunds', 'contact'].map(p => <Route key={p} path={`/${p}`} element={<PolicyPage page={p} />} />)}

        {/* Root: landing page for guests, dashboard redirect once signed in */}
        <Route path="/" element={<RootRoute />} />

        {/* ── Super Admin ── */}
        <Route path="/super-admin" element={<ProtectedRoute roles={['super_admin']}><AppLayout /></ProtectedRoute>}>
          <Route path="dashboard"      element={<SuperAdminDashboard />} />
          <Route path="schools"        element={<SchoolsList />} />
          <Route path="schools/create" element={<CreateSchool />} />
          <Route path="schools/:id/edit" element={<EditSchoolPage />} />
          <Route path="billing"        element={<BillingPage />} />
          <Route path="explore-map"    element={<ExploreMapPage />} />
          <Route path="profile"        element={<ProfileSettingsPage />} />
        </Route>

        {/* ── School Admin and office staff (canOpen limits their pages) ── */}
        <Route path="/admin" element={<ProtectedRoute roles={['school_admin', ...OFFICE_ROLES]}><AppLayout /></ProtectedRoute>}>
          <Route path="dashboard"    element={<ByRole admin={<SchoolAdminDashboard />} office={<OfficeDashboard />} />} />
          <Route path="students"          element={<StudentsPage />} />
          <Route path="students/add"      element={<AddStudentPage />} />
          <Route path="students/promote"  element={<StudentPromotionPage />} />
          <Route path="students/id-cards" element={<IDCardPage />} />
          <Route path="students/import"   element={<ImportStudentsPage />} />
          <Route path="students/:id"      element={<StudentDetail />} />
          <Route path="students/:id/edit" element={<AddStudentPage />} />
          <Route path="admissions"   element={<AdmissionsPage />} />
          <Route path="calendar"     element={<CalendarPage />} />
          <Route path="staff-attendance" element={<StaffAttendancePage />} />
          <Route path="payroll"      element={<PayrollPage />} />
          <Route path="library"      element={<LibraryPage />} />
          <Route path="transport"    element={<TransportPage />} />
          <Route path="front-desk"   element={<FrontDeskPage />} />
          <Route path="helpdesk"     element={<HelpdeskPage />} />
          <Route path="staff-logins" element={<StaffLoginsPage />} />
          <Route path="subscription" element={<SubscriptionPage />} />
          <Route path="final-report" element={<FinalReportPage />} />
          <Route path="activity"     element={<ActivityLogPage />} />
          <Route path="teachers"     element={<TeachersPage />} />
          <Route path="teachers/add" element={<AddTeacherPage />} />
          <Route path="teachers/:id/edit" element={<AddTeacherPage />} />
          <Route path="classes"      element={<ClassesPage />} />
          <Route path="attendance"   element={<AttendancePage />} />
          <Route path="attendance/scan" element={<ScanAttendancePage />} />
          <Route path="attendance/report" element={<AttendanceReportPage />} />
          <Route path="fees"         element={<FeesPage />} />
          <Route path="fees/collect" element={<FeeCollectionPage />} />
          <Route path="fees/collect/:studentId" element={<FeeCollectionPage />} />
          <Route path="exams"        element={<ExamsPage />} />
          <Route path="exams/:id/admit-cards" element={<AdmitCardsPage />} />
          <Route path="exams/:id/marks" element={<ExamMarksPage />} />
          <Route path="results"      element={<ResultsPage />} />
          <Route path="homework"     element={<HomeworkPage />} />
          <Route path="notices"      element={<ByRole admin={<NoticeBoardPage />} office={<NoticesPage />} />} />
          <Route path="timetable"    element={<TimetablePage />} />
          <Route path="leaves"       element={<LeavesPage />} />
          <Route path="accounting"   element={<AccountingPage />} />
          <Route path="scholarships" element={<ScholarshipsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="settings"     element={<SchoolSettingsPage />} />
          <Route path="profile"      element={<ProfileSettingsPage />} />
        </Route>

        {/* ── Teacher ── */}
        <Route path="/teacher" element={<ProtectedRoute roles={['teacher']}><AppLayout /></ProtectedRoute>}>
          <Route path="dashboard"     element={<TeacherDashboard />} />
          <Route path="attendance"    element={<TeacherAttendancePage />} />
          <Route path="homework"      element={<TeacherHomeworkPage />} />
          <Route path="timetable"     element={<TeacherTimetablePage />} />
          <Route path="exams"         element={<TeacherExamPage />} />
          <Route path="exams/:id/marks" element={<ExamMarksPage />} />
          <Route path="calendar"      element={<CalendarPage />} />
          <Route path="results"       element={<ResultsPage />} />
          <Route path="final-report"  element={<FinalReportPage />} />
          <Route path="notices"       element={<NoticesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="leaves"        element={<LeavesPage />} />
          <Route path="profile"       element={<ProfileSettingsPage />} />
        </Route>

        {/* ── Parent ── */}
        <Route path="/parent" element={<ProtectedRoute roles={['parent']}><AppLayout /></ProtectedRoute>}>
          <Route path="dashboard"     element={<ParentDashboard />} />
          <Route path="attendance"    element={<ParentAttendancePage />} />
          <Route path="fees"          element={<FamilyFeesPage />} />
          <Route path="results"       element={<FamilyResultsPage />} />
          <Route path="timetable"     element={<FamilyTimetablePage />} />
          <Route path="leaves"        element={<FamilyLeavePage />} />
          <Route path="services"      element={<FamilyServicesPage />} />
          <Route path="helpdesk"      element={<HelpdeskPage />} />
          <Route path="calendar"      element={<CalendarPage />} />
          <Route path="homework"      element={<ParentHomeworkPage />} />
          <Route path="notices"       element={<NoticesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile"       element={<ProfileSettingsPage />} />
        </Route>

        {/* ── Student ── */}
        <Route path="/student" element={<ProtectedRoute roles={['student']}><AppLayout /></ProtectedRoute>}>
          <Route path="dashboard"     element={<StudentDashboard />} />
          <Route path="attendance"    element={<StudentAttendancePage />} />
          <Route path="fees"          element={<FamilyFeesPage />} />
          <Route path="results"       element={<FamilyResultsPage />} />
          <Route path="services"      element={<FamilyServicesPage />} />
          <Route path="helpdesk"      element={<HelpdeskPage />} />
          <Route path="calendar"      element={<CalendarPage />} />
          <Route path="timetable"     element={<FamilyTimetablePage />} />
          <Route path="homework"      element={<StudentHomeworkPage />} />
          <Route path="leaves"        element={<FamilyLeavePage />} />
          <Route path="notices"       element={<NoticesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile"       element={<ProfileSettingsPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
