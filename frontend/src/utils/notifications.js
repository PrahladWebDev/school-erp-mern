import { homePath, isOffice } from './roles';

// Shared metadata + role-aware routing for in-app notifications.
// Notification documents store a generic `type`; the actual page that type
// links to differs per role since each role has its own route prefix
// (see App.js). This keeps that mapping in one place.

export const NOTIFICATION_TYPE_META = {
  notice:      { icon: '📢', label: 'Notice',      color: 'info' },
  homework:    { icon: '📝', label: 'Homework',    color: 'primary' },
  leave:       { icon: '🌿', label: 'Leave',       color: 'success' },
  fees:        { icon: '💰', label: 'Fees',        color: 'warning' },
  exam:        { icon: '🏆', label: 'Exam',        color: 'accent' },
  attendance:  { icon: '✅', label: 'Attendance',  color: 'danger' },
  timetable:   { icon: '📅', label: 'Timetable',   color: 'info' },
  scholarship: { icon: '🎓', label: 'Scholarship', color: 'success' },
  admission:   { icon: '🗂️', label: 'Admission',   color: 'primary' },
  library:     { icon: '📖', label: 'Library',     color: 'info' },
  helpdesk:    { icon: '💬', label: 'Helpdesk',    color: 'warning' },
  gatepass:    { icon: '🚪', label: 'Gate Pass',   color: 'danger' },
  general:     { icon: '🔔', label: 'General',     color: 'gray' },
};

const ROUTE_BY_TYPE = {
  notice:      { school_admin: '/admin/notices',     teacher: '/teacher/notices',    parent: '/parent/notices',    student: '/student/notices' },
  homework:    { school_admin: '/admin/homework',    teacher: '/teacher/homework',   parent: '/parent/homework',   student: '/student/homework' },
  leave:       { school_admin: '/admin/leaves',      teacher: '/teacher/leaves',     parent: '/parent/leaves',     student: '/student/leaves' },
  fees:        { school_admin: '/admin/fees',        parent: '/parent/fees',         student: '/student/fees' },
  exam:        { school_admin: '/admin/results',     teacher: '/teacher/exams',      parent: '/parent/results',    student: '/student/results' },
  attendance:  { school_admin: '/admin/attendance',  teacher: '/teacher/attendance', parent: '/parent/attendance', student: '/student/attendance' },
  timetable:   { school_admin: '/admin/timetable',   teacher: '/teacher/timetable', parent: '/parent/timetable', student: '/student/timetable' },
  scholarship: { school_admin: '/admin/scholarships' },
  admission:   { school_admin: '/admin/admissions', receptionist: '/admin/admissions' },
  helpdesk:    { school_admin: '/admin/helpdesk', receptionist: '/admin/helpdesk', parent: '/parent/helpdesk', student: '/student/helpdesk' },
  gatepass:    { school_admin: '/admin/front-desk', parent: '/parent/notifications' },
  library:     { school_admin: '/admin/library', parent: '/parent/services', student: '/student/services' },
};

export function getNotificationLink(type, role) {
  return (ROUTE_BY_TYPE[type] && ROUTE_BY_TYPE[type][role]) || (type === 'notice' && isOffice(role) && '/admin/notices') || homePath(role);
}

export function timeAgo(dateStr) {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
