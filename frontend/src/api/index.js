import axios from 'axios';
import { shrinkForm } from '../utils/shrinkImage';
import { viewedYear, forgetSession } from '../utils/session';

export const API_BASE = process.env.REACT_APP_API_URL || '/api';
// Pictures kept on the server are stored as /media/...; full addresses stay as they are
export const media = (url) => (url?.startsWith('/media/') ? `${API_BASE}${url}` : url);

// Logging out clears everything except the chosen language
export const clearSession = () => {
  const lang = localStorage.getItem('lang');
  localStorage.clear();
  if (lang) localStorage.setItem('lang', lang);
  forgetSession();
};

const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// ─── Request Interceptor ───────────────────────────────────────────────────────
api.interceptors.request.use(
  async (config) => {
    if (config.data instanceof FormData) config.data = await shrinkForm(config.data); // large photos
    const token = localStorage.getItem('accessToken');
    if (token) config.headers.Authorization = `Bearer ${token}`;

    const schoolId = localStorage.getItem('schoolId');
    if (schoolId) config.headers['x-school-id'] = schoolId;
    if (viewedYear()) config.headers['x-session'] = viewedYear(); // looking at an old session

    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor ──────────────────────────────────────────────────────
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(prom => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Nginx refuses a large file without the headers a browser needs, so it looks like a lost connection
    if (!error.response && originalRequest?.data instanceof FormData) {
      error.response = { data: { message: 'The file could not be sent. It may be too large, or the internet is off.' } };
    }

    // PDF requests get their error message as a blob; read it back
    if (error.response?.data instanceof Blob) {
      try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* not JSON */ }
    }
    // "Validation failed" alone helps nobody: show the first real problem
    const first = error.response?.data?.errors?.[0];
    if (first?.message) error.response.data.message = first.message;

    const isAuthEndpoint = originalRequest?.url?.includes('/auth/login') ||
                            originalRequest?.url?.includes('/auth/refresh');

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        }).catch(err => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) {
        isRefreshing = false;
        clearSession();
        window.location.href = '/login';
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
        const { accessToken, refreshToken: newRefreshToken } = data.data;
        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', newRefreshToken); // the old one stops working
        api.defaults.headers.Authorization = `Bearer ${accessToken}`;
        processQueue(null, accessToken);
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (err) {
        processQueue(err, null);
        clearSession();
        window.location.href = '/login';
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export default api;

// ─── Auth API ──────────────────────────────────────────────────────────────────
export const authAPI = {
  login:           (data) => api.post('/auth/login', data),
  logout:          ()     => api.post('/auth/logout'),
  getMe:           ()     => api.get('/auth/me'),
  // Changing the password ends old sessions, so keep the new tokens this returns
  changePassword:  (data) => api.put('/auth/change-password', data).then(r => {
    localStorage.setItem('accessToken', r.data.data.accessToken);
    localStorage.setItem('refreshToken', r.data.data.refreshToken);
    return r;
  }),
  updateProfile:   (data) => api.put('/auth/update-profile', data),
  uploadAvatar:    (formData) => api.post('/auth/avatar', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  forgotPassword:  (data) => api.post('/auth/forgot-password', data),
  resetPassword:   (token, data) => api.post(`/auth/reset-password/${token}`, data),
};

// ─── Super Admin API ───────────────────────────────────────────────────────────
export const superAdminAPI = {
  getDashboard:       ()       => api.get('/super-admin/dashboard'),
  getSchools:         (params) => api.get('/super-admin/schools', { params }),
  createSchool:       (data)   => api.post('/super-admin/schools', data),
  getSchoolById:      (id)     => api.get(`/super-admin/schools/${id}`),
  updateSchool:       (id, data) => api.put(`/super-admin/schools/${id}`, data),
  updateSchoolStatus: (id, data) => api.patch(`/super-admin/schools/${id}/status`, data),
  resetSchoolAdmin:   (id)     => api.post(`/super-admin/schools/${id}/reset-admin`),
  getPlatformInfo:    ()       => api.get('/super-admin/platform-info'),
  savePlatformInfo:   (data)   => api.put('/super-admin/platform-info', data),
  updateSubscription: (id, data) => api.put(`/super-admin/schools/${id}/subscription`, data),
  getUsers:           (params) => api.get('/super-admin/users', { params }),
  getAuditLogs:       (params) => api.get('/super-admin/audit-logs', { params }),
  syncStats:          ()       => api.post('/super-admin/sync-stats'),
  getCacheStatus:     ()       => api.get('/super-admin/cache-status'),
  clearAllCache:      ()       => api.delete('/super-admin/cache'),
  clearSchoolCache:   (id)     => api.delete(`/super-admin/schools/${id}/cache`),
  getBilling:         ()       => api.get('/super-admin/billing'),
  getInvoices:        (params) => api.get('/super-admin/billing/invoices', { params }),
  getInvoice:         (number) => api.get(`/super-admin/billing/invoices/${number}`, { responseType: 'blob' }),
  updatePlan:         (id, data) => api.put(`/super-admin/billing/plans/${id}`, data),
  renewSchool:        (id, data) => api.post(`/super-admin/schools/${id}/renew`, data),
  setEndDate:         (id, endDate) => api.put(`/super-admin/schools/${id}/end-date`, { endDate }),
  migrateDbUris:      ()       => api.post('/super-admin/migrate-db-uris'),
};

// ─── School API ────────────────────────────────────────────────────────────────
export const schoolAPI = {
  getMySchool: ()     => api.get('/schools/my-school'),
  updateSchool:(data) => api.put('/schools/my-school', data),
  getHowToPay: (plan, cycle) => api.get('/schools/my-subscription/how-to-pay', { params: { plan, cycle } }),
  getSubscription: () => api.get('/schools/my-subscription'),
  getInvoice:  (number) => api.get(`/schools/invoices/${number}`, { responseType: 'blob' }),
  getPaymentSettings: () => api.get('/schools/payment-settings'),
  savePaymentSettings: (data) => api.put('/schools/payment-settings', data),
  createDeviceKey: () => api.post('/schools/device-key'),
  getActivity: (params) => api.get('/schools/activity-log', { params }),
  uploadLogo:  (formData) => api.post('/schools/my-school/logo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
};

// ─── Student API ───────────────────────────────────────────────────────────────
export const studentAPI = {
  getAll:             (params)      => api.get('/students', { params }),
  getById:            (id)          => api.get(`/students/${id}`),
  create:             (data)        => api.post('/students', data),
  update:             (id, data)    => api.put(`/students/${id}`, data),
  delete:             (id)          => api.delete(`/students/${id}`),
  promote:            (id, data)    => api.post(`/students/${id}/promote`, data),
  bulkPromote:        (data)        => api.post('/students/bulk-promote', data),
  transfer:           (id, data)    => api.post(`/students/${id}/transfer`, data),
  getStats:           (params)      => api.get('/students/stats', { params }),
  resetCredentials:   (id)          => api.post(`/students/${id}/reset-credentials`),
  resetParent:        (id, guardianId) => api.post(`/students/${id}/reset-credentials?for=parent`, { guardianId }),
  setStatus:          (id, status)  => api.patch(`/students/${id}/status`, { status }),
  importRows:         (data)        => api.post('/students/import', data, { timeout: 120000 }),
  getCertificate:     (id, params)  => api.get(`/students/${id}/certificate`, { params, responseType: 'blob' }),
  deleteDoc:          (id, docId)   => api.delete(`/students/${id}/documents/${docId}`),
  uploadPhoto:  (id, formData) => api.post(`/students/${id}/upload-photo`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  uploadDoc:    (id, formData) => api.post(`/students/${id}/documents`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
};

// ─── Teacher API ───────────────────────────────────────────────────────────────
export const teacherAPI = {
  getAll:             (params)    => api.get('/teachers', { params }),
  getById:            (id)        => api.get(`/teachers/${id}`),
  create:             (data)      => api.post('/teachers', data),
  update:             (id, data)  => api.put(`/teachers/${id}`, data),
  addSalary:          (id, data)  => api.post(`/teachers/${id}/salary`, data),
  updateSalary:       (id, recId, data) => api.put(`/teachers/${id}/salary/${recId}`, data),
  paySalary:          (id, recId, data) => api.post(`/teachers/${id}/salary/${recId}/pay`, data),
  deleteSalary:       (id, recId) => api.delete(`/teachers/${id}/salary/${recId}`),
  getPayslip:         (id, recId) => api.get(`/teachers/${id}/salary/${recId}/payslip`, { responseType: 'blob' }),
  runPayroll:         (data)      => api.post('/teachers/payroll/run', data, { timeout: 120000 }),
  getSalaryReport:    (params)    => api.get('/teachers/salary-records', { params }),
  resetCredentials:   (id)        => api.post(`/teachers/${id}/reset-credentials`),
  uploadPhoto:        (id, formData) => api.post(`/teachers/${id}/photo`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
};

// ─── Class API ─────────────────────────────────────────────────────────────────
export const classAPI = {
  getAll:   (params)   => api.get('/classes', { params }),
  getById:  (id)       => api.get(`/classes/${id}`),
  getSessions: ()      => api.get('/classes/sessions'),
  create:   (data)     => api.post('/classes', data),
  update:   (id, data) => api.put(`/classes/${id}`, data),
  delete:   (id)       => api.delete(`/classes/${id}`),
  rollover: (data)     => api.post('/classes/rollover', data),
};

// ─── Attendance API ────────────────────────────────────────────────────────────
export const attendanceAPI = {
  mark:              (data)   => api.post('/attendance', data),
  get:               (params) => api.get('/attendance', { params }),
  getTodaySummary:   ()       => api.get('/attendance/today-summary'),
  getMonthlyReport:  (params) => api.get('/attendance/monthly-report', { params }),
  getStudentHistory: (id, params) => api.get(`/attendance/student/${id}`, { params }),
  scan:              (code)   => api.post('/attendance/scan', { code }),
  finishScan:        ()       => api.post('/attendance/scan/finish', {}, { timeout: 120000 }),
  getStaff:          (date)   => api.get('/attendance/teacher', { params: { date } }),
  markTeacher:       (data)   => api.post('/attendance/teacher', data),
};

// ─── Fees API ──────────────────────────────────────────────────────────────────
export const feesAPI = {
  getStructures:      (params) => api.get('/fees/structures', { params }),
  createStructure:    (data)   => api.post('/fees/structures', data),
  updateStructure:    (id, data) => api.put(`/fees/structures/${id}`, data),
  deleteStructure:    (id)     => api.delete(`/fees/structures/${id}`),
  assignToStudent:    (data)   => api.post('/fees/assign', data, { timeout: 120000 }),
  collectMultiple:    (data)   => api.post('/fees/collect', data),
  cancelReceipt:      (receiptNo, reason) => api.post(`/fees/receipt/${receiptNo}/cancel`, { reason }),
  setConcession:      (id, data) => api.patch(`/fees/${id}/concession`, data),
  deleteFee:          (id)     => api.delete(`/fees/${id}`),
  getDefaulters:      (params) => api.get('/fees/defaulters', { params }),
  sendReminders:      (studentIds) => api.post('/fees/reminders', { studentIds }, { timeout: 120000 }),
  getDayBook:         (params) => api.get('/fees/day-book', { params }),
  collectPayment:     (id, data) => api.post(`/fees/${id}/collect`, data),
  getStudentFees:     (id, params) => api.get(`/fees/student/${id}`, { params }),
  getPendingFees:     (params) => api.get('/fees/pending', { params }),
  getCollectionReport:(params) => api.get('/fees/collection-report', { params }),
  getReceipt:         (receiptNo) => api.get(`/fees/receipt/${receiptNo}`, { responseType: 'blob' }),
  // Paying online
  getPayOptions:      ()       => api.get('/fees/online/options'),
  getMyOnline:        (studentId) => api.get(`/fees/online/student/${studentId}`),
  startUpi:           (studentId, feePaymentIds) => api.post('/fees/online/upi', { studentId, feePaymentIds }),
  sendUtr:            (id, utr) => api.post(`/fees/online/${id}/utr`, { utr }),
  startRazorpay:      (studentId, feePaymentIds) => api.post('/fees/online/razorpay', { studentId, feePaymentIds }),
  verifyRazorpay:     (id, data) => api.post(`/fees/online/${id}/verify`, data),
  checkOnline:        (id)     => api.post(`/fees/online/${id}/check`),
  getOnline:          (params) => api.get('/fees/online', { params }),
  approveOnline:      (id)     => api.post(`/fees/online/${id}/approve`),
  rejectOnline:       (id, reason) => api.post(`/fees/online/${id}/reject`, { reason }),
};

// ─── Exam API ──────────────────────────────────────────────────────────────────
export const examAPI = {
  getAll:          (params)      => api.get('/exams', { params }),
  getById:         (id)          => api.get(`/exams/${id}`),
  create:          (data)        => api.post('/exams', data),
  update:          (id, data)    => api.put(`/exams/${id}`, data),
  delete:          (id)          => api.delete(`/exams/${id}`),
  getMarks:        (id)          => api.get(`/exams/${id}/marks`),
  enterMarks:      (id, data)    => api.post(`/exams/${id}/marks`, data),
  getResults:      (params)      => api.get('/exams/results', { params }),
  publish:         (id, publish = true) => api.post(`/exams/${id}/publish`, { publish }),
  getAnalysis:     (id)          => api.get(`/exams/${id}/analysis`),
  getAdmitCards:   (id)          => api.get(`/exams/${id}/admit-cards`),
  updateAdmitCards: (id, data)   => api.put(`/exams/${id}/admit-cards`, data),
  getAdmitCardsPdf: (id, studentIds) => api.get(`/exams/${id}/admit-cards/pdf`, { params: { studentIds: studentIds.join(',') }, responseType: 'blob', timeout: 120000 }),
  getReportCard:   (examId, studentId) =>
    api.get(`/exams/${examId}/report-card/${studentId}`, { responseType: 'blob' }),
};

// ─── Homework API ──────────────────────────────────────────────────────────────
export const homeworkAPI = {
  getAll:   (params)   => api.get('/homework', { params }),
  getById:  (id)       => api.get(`/homework/${id}`),
  create:   (formData) => api.post('/homework', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  update:   (id, data) => api.put(`/homework/${id}`, data),
  delete:   (id)       => api.delete(`/homework/${id}`),
};

// ─── Notice Board API ──────────────────────────────────────────────────────────
export const noticeAPI = {
  getAll:   (params)   => api.get('/notice-board', { params }),
  getById:  (id)       => api.get(`/notice-board/${id}`),
  create:   (data)     => api.post('/notice-board', data),
  update:   (id, data) => api.put(`/notice-board/${id}`, data),
  delete:   (id)       => api.delete(`/notice-board/${id}`),
};

// ─── Leave API ─────────────────────────────────────────────────────────────────
export const leaveAPI = {
  getAll:  (params)    => api.get('/leaves', { params }),
  apply:   (data)      => api.post('/leaves', data),
  approve: (id, data)  => api.patch(`/leaves/${id}/approve`, data),
  cancel:  (id)        => api.patch(`/leaves/${id}/cancel`),
};

// ─── Timetable API ─────────────────────────────────────────────────────────────
export const timetableAPI = {
  getMy:  (params) => api.get('/timetable/my', { params }), // students and parents
  getTeacher: ()   => api.get('/timetable/teacher'),
  get:    (params) => api.get('/timetable', { params }),
  getOverview: ()  => api.get('/timetable/overview'), // admin: every class
  create: (data)   => api.post('/timetable', data),
};

// ─── Accounting API ────────────────────────────────────────────────────────────
export const accountingAPI = {
  getSummary:      (params) => api.get('/accounting/summary', { params }),
  getExpenses:     (params) => api.get('/accounting/expenses', { params }),
  createExpense:   (data)   => api.post('/accounting/expenses', data),
  updateExpense:   (id, data) => api.put(`/accounting/expenses/${id}`, data),
  deleteExpense:   (id)     => api.delete(`/accounting/expenses/${id}`),
};

// ─── Scholarship API ───────────────────────────────────────────────────────────
export const scholarshipAPI = {
  getAll:           (params)     => api.get('/scholarships', { params }),
  create:           (data)       => api.post('/scholarships', data),
  update:           (id, data)   => api.put(`/scholarships/${id}`, data),
  apply:            (id, data)   => api.post(`/scholarships/${id}/apply`, data),
  updateApplication:(id, appId, data) => api.patch(`/scholarships/${id}/applications/${appId}`, data),
};

// ─── Dashboard API ─────────────────────────────────────────────────────────────
export const dashboardAPI = {
  getSchoolAdmin: () => api.get('/dashboard/school-admin'),
  getTeacher:     () => api.get('/dashboard/teacher'),
  getStudent:     () => api.get('/dashboard/student'),
  getOffice:      () => api.get('/dashboard/office'),
};

// ─── Notification API ──────────────────────────────────────────────────────────
export const notificationAPI = {
  getAll:          (params) => api.get('/notifications', { params }),
  getUnreadCount:  ()       => api.get('/notifications/unread-count'),
  markRead:        (id)     => api.patch(`/notifications/${id}/read`),
  markAllRead:     ()       => api.patch('/notifications/mark-all-read'),
  create:          (data)   => api.post('/notifications', data),
  delete:          (id)     => api.delete(`/notifications/${id}`),
};

// ─── Report API ────────────────────────────────────────────────────────────────
export const reportAPI = {
  getAttendanceSheet: (params) =>
    api.get('/reports/attendance-sheet', { params, responseType: 'blob' }),
  getIDCards: (params) =>
    api.get('/reports/id-cards', { params, responseType: 'blob' }),
};

// ─── Parent API ────────────────────────────────────────────────────────────────
export const parentAPI = {
  getChildren: () => api.get('/parents/children'),
};

// ─── Admissions ────────────────────────────────────────────────────────────────
export const enquiryAPI = {
  getAll:  (params)   => api.get('/enquiries', { params }),
  getById: (id)       => api.get(`/enquiries/${id}`),
  create:  (data)     => api.post('/enquiries', data),
  update:  (id, data) => api.put(`/enquiries/${id}`, data),
};
export const publicAPI = { // no login
  getDemoLogins: ()       => api.get('/public/demo-logins'),
  getAbout:  ()           => api.get('/public/about'),
  getSchool: (code)       => api.get(`/public/schools/${encodeURIComponent(code)}`),
  apply:     (code, data) => api.post(`/public/schools/${encodeURIComponent(code)}/apply`, data),
};

// ─── Calendar ──────────────────────────────────────────────────────────────────
export const calendarAPI = {
  getAll: (params)   => api.get('/calendar', { params }),
  create: (data)     => api.post('/calendar', data),
  update: (id, data) => api.put(`/calendar/${id}`, data),
  delete: (id)       => api.delete(`/calendar/${id}`),
};

// ─── Library ───────────────────────────────────────────────────────────────────
export const libraryAPI = {
  getBooks:   (params)   => api.get('/library/books', { params }),
  createBook: (data)     => api.post('/library/books', data),
  updateBook: (id, data) => api.put(`/library/books/${id}`, data),
  deleteBook: (id)       => api.delete(`/library/books/${id}`),
  getIssues:  (params)   => api.get('/library/issues', { params }),
  issue:      (data)     => api.post('/library/issues', data),
  returnBook: (id, data) => api.post(`/library/issues/${id}/return`, data),
  payFine:    (id)       => api.post(`/library/issues/${id}/pay-fine`),
  remind:     ()         => api.post('/library/issues/remind'),
};

// ─── Transport ─────────────────────────────────────────────────────────────────
export const transportAPI = {
  getAll:      ()         => api.get('/transport'),
  create:      (data)     => api.post('/transport', data),
  update:      (id, data) => api.put(`/transport/${id}`, data),
  delete:      (id)       => api.delete(`/transport/${id}`),
  getStudents: (id)       => api.get(`/transport/${id}/students`),
  assign:      (id, data) => api.post(`/transport/${id}/students`, data),
  unassign:    (studentId) => api.delete(`/transport/students/${studentId}`),
};

// ─── Helpdesk ──────────────────────────────────────────────────────────────────
export const helpdeskAPI = {
  getAll:    (params)     => api.get('/helpdesk', { params }),
  getById:   (id)         => api.get(`/helpdesk/${id}`),
  create:    (data)       => api.post('/helpdesk', data),
  reply:     (id, data)   => api.post(`/helpdesk/${id}/messages`, data),
  setStatus: (id, status) => api.patch(`/helpdesk/${id}/status`, { status }),
};

// ─── Front desk ────────────────────────────────────────────────────────────────
export const frontDeskAPI = {
  getVisitors: (params)     => api.get('/front-desk/visitors', { params }),
  addVisitor:  (data)       => api.post('/front-desk/visitors', data),
  checkOut:    (id)         => api.post(`/front-desk/visitors/${id}/checkout`),
  getPasses:   (params)     => api.get('/front-desk/gate-passes', { params }),
  addPass:     (data)       => api.post('/front-desk/gate-passes', data),
  resendOtp:   (id)         => api.post(`/front-desk/gate-passes/${id}/resend`),
  verifyOtp:   (id, otp)    => api.post(`/front-desk/gate-passes/${id}/verify`, { otp }),
  approvePass: (id, reason) => api.post(`/front-desk/gate-passes/${id}/approve`, { reason }),
  cancelPass:  (id)         => api.post(`/front-desk/gate-passes/${id}/cancel`),
  getPassPdf:  (id)         => api.get(`/front-desk/gate-passes/${id}/pdf`, { responseType: 'blob' }),
};

// ─── Final report card ─────────────────────────────────────────────────────────
export const finalReportAPI = {
  get:              (classId) => api.get('/final-reports', { params: { classId } }),
  saveConfig:       (data)    => api.put('/final-reports/config', data),
  saveCoScholastic: (data)    => api.put('/final-reports/co-scholastic', data),
  publish:          (classId, publish) => api.post('/final-reports/publish', { classId, publish }),
  getCards:         (classId, studentIds) => api.get('/final-reports/cards', { params: { classId, studentIds }, responseType: 'blob', timeout: 120000 }),
  getForStudent:    (studentId) => api.get(`/final-reports/student/${studentId}`),
  getCard:          (studentId, classId) => api.get(`/final-reports/student/${studentId}/${classId}`, { responseType: 'blob' }),
};

// ─── Office staff logins ───────────────────────────────────────────────────────
export const staffUserAPI = {
  getAll:        ()         => api.get('/staff-users'),
  create:        (data)     => api.post('/staff-users', data),
  update:        (id, data) => api.put(`/staff-users/${id}`, data),
  resetPassword: (id)       => api.post(`/staff-users/${id}/reset-password`),
};
