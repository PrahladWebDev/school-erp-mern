// ─── Nav configs per role ─────────────────────────────────────────────────────
export const NAV = {
  super_admin: [
    { section: 'Main', items: [
      { to: '/super-admin/dashboard',    icon: '📊', label: 'Dashboard' },
      { to: '/super-admin/schools',      icon: '🏫', label: 'Schools' },
      { to: '/super-admin/billing',      icon: '💳', label: 'Billing' },
      { to: '/super-admin/explore-map',  icon: '🗺️', label: 'Explore Map' },
    ]},
    { section: 'Account', items: [
      { to: '/super-admin/profile',      icon: '👤', label: 'Profile & Settings' },
    ]},
  ],
  school_admin: [
    { section: 'Overview', items: [
      { to: '/admin/dashboard',  icon: '📊', label: 'Dashboard' },
      { to: '/admin/calendar',   icon: '🗓️', label: 'Calendar' },
    ]},
    { section: 'People', items: [
      { to: '/admin/admissions',       icon: '🗂️', label: 'Admissions' },
      { to: '/admin/students',         icon: '👨‍🎓', label: 'Students' },
      { to: '/admin/students/promote', icon: '🎓',  label: 'Promote Students' },
      { to: '/admin/students/id-cards',icon: '🪪',  label: 'ID Cards' },
      { to: '/admin/teachers',         icon: '👩‍🏫', label: 'Teachers' },
      { to: '/admin/classes',          icon: '🏛️',  label: 'Classes' },
    ]},
    { section: 'Staff', items: [
      { to: '/admin/staff-attendance', icon: '🕘', label: 'Staff Attendance' },
      { to: '/admin/payroll',          icon: '💼', label: 'Payroll' },
      { to: '/admin/staff-logins',     icon: '🔑', label: 'Staff Logins' },
    ]},
    { section: 'Academic', items: [
      { to: '/admin/timetable',  icon: '📅', label: 'Timetable' },
      { to: '/admin/attendance', icon: '✅', label: 'Attendance' },
      { to: '/admin/attendance/scan', icon: '📷', label: 'Scan Attendance' },
      { to: '/admin/attendance/report', icon: '📈', label: 'Attendance Report' },
      { to: '/admin/homework',   icon: '📝', label: 'Homework' },
      { to: '/admin/leaves',     icon: '🌿', label: 'Leaves' },
    ]},
    { section: 'Exams & Results', items: [
      { to: '/admin/exams',      icon: '📋', label: 'Exams' },
      { to: '/admin/results',    icon: '🏆', label: 'Results' },
      { to: '/admin/final-report', icon: '🎖️', label: 'Final Report Card' },
    ]},
    { section: 'Finance', items: [
      { to: '/admin/fees',        icon: '💰', label: 'Fees' },
      { to: '/admin/accounting',  icon: '📒', label: 'Accounting' },
      { to: '/admin/scholarships',icon: '🎓', label: 'Scholarships' },
    ]},
    { section: 'Services', items: [
      { to: '/admin/library',   icon: '📖', label: 'Library' },
      { to: '/admin/transport', icon: '🚌', label: 'Transport' },
      { to: '/admin/front-desk', icon: '🛎️', label: 'Front Desk' },
      { to: '/admin/helpdesk',  icon: '💬', label: 'Helpdesk' },
    ]},
    { section: 'Communication', items: [
      { to: '/admin/notices',       icon: '📢', label: 'Notice Board' },
      { to: '/admin/notifications', icon: '🔔', label: 'Notifications' },
    ]},
    { section: 'Settings', items: [
      { to: '/admin/settings', icon: '⚙️', label: 'School Settings' },
      { to: '/admin/subscription', icon: '💳', label: 'Subscription' },
      { to: '/admin/activity', icon: '🧾', label: 'Activity Log' },
      { to: '/admin/profile',  icon: '👤', label: 'Profile & Settings' },
    ]},
  ],
  teacher: [
    { section: 'Overview', items: [
      { to: '/teacher/dashboard',  icon: '📊', label: 'Dashboard' },
    ]},
    { section: 'Classroom', items: [
      { to: '/teacher/attendance', icon: '✅', label: 'Take Attendance' },
      { to: '/teacher/homework',   icon: '📝', label: 'Homework' },
      { to: '/teacher/timetable',  icon: '📅', label: 'Timetable' },
    ]},
    { section: 'Exams', items: [
      { to: '/teacher/exams',   icon: '📋', label: 'Exams' },
      { to: '/teacher/results', icon: '🏆', label: 'Results' },
      { to: '/teacher/final-report', icon: '🎖️', label: 'Final Report Card' },
    ]},
    { section: 'Other', items: [
      { to: '/teacher/leaves',        icon: '🌿', label: 'Leaves' },
      { to: '/teacher/calendar',      icon: '🗓️', label: 'Calendar' },
      { to: '/teacher/notices',       icon: '📢', label: 'Notices' },
      { to: '/teacher/notifications', icon: '🔔', label: 'Notifications' },
      { to: '/teacher/profile',       icon: '👤', label: 'Profile & Settings' },
    ]},
  ],
  parent: [
    { section: 'Main', items: [
      { to: '/parent/dashboard',     icon: '📊', label: 'Dashboard' },
      { to: '/parent/attendance',    icon: '✅', label: "Child's Attendance" },
      { to: '/parent/fees',          icon: '💰', label: 'Fee Status' },
      { to: '/parent/results',       icon: '🏆', label: 'Results' },
      { to: '/parent/homework',      icon: '📝', label: 'Homework' },
      { to: '/parent/timetable',     icon: '📅', label: 'Timetable' },
      { to: '/parent/leaves',        icon: '🌿', label: 'Apply Leave' },
      { to: '/parent/services',      icon: '🚌', label: 'Transport & Library' },
      { to: '/parent/helpdesk',      icon: '💬', label: 'Helpdesk' },
      { to: '/parent/calendar',      icon: '🗓️', label: 'Calendar' },
      { to: '/parent/notices',       icon: '📢', label: 'Notices' },
      { to: '/parent/notifications', icon: '🔔', label: 'Notifications' },
      { to: '/parent/profile',       icon: '👤', label: 'Profile & Settings' },
    ]},
  ],
  student: [
    { section: 'Main', items: [
      { to: '/student/dashboard',     icon: '📊', label: 'Dashboard' },
      { to: '/student/attendance',    icon: '✅', label: 'My Attendance' },
      { to: '/student/fees',          icon: '💰', label: 'My Fees' },
      { to: '/student/results',       icon: '🏆', label: 'My Results' },
      { to: '/student/homework',      icon: '📝', label: 'Homework' },
      { to: '/student/timetable',     icon: '📅', label: 'Timetable' },
      { to: '/student/leaves',        icon: '🌿', label: 'Apply Leave' },
      { to: '/student/services',      icon: '🚌', label: 'Transport & Library' },
      { to: '/student/helpdesk',      icon: '💬', label: 'Helpdesk' },
      { to: '/student/calendar',      icon: '🗓️', label: 'Calendar' },
      { to: '/student/notices',       icon: '📢', label: 'Notices' },
      { to: '/student/notifications', icon: '🔔', label: 'Notifications' },
      { to: '/student/profile',       icon: '👤', label: 'Profile & Settings' },
    ]},
  ],
};

// Office staff: their own pages, then the ones everybody has
const office = (...items) => [
  { section: 'Main', items: [{ to: '/admin/dashboard', icon: '📊', label: 'Dashboard' }, ...items] },
  { section: 'Other', items: [
    { to: '/admin/calendar',      icon: '🗓️', label: 'Calendar' },
    { to: '/admin/notices',       icon: '📢', label: 'Notices' },
    { to: '/admin/notifications', icon: '🔔', label: 'Notifications' },
    { to: '/admin/profile',       icon: '👤', label: 'Profile & Settings' },
  ]},
];
NAV.accountant = office(
  { to: '/admin/fees',       icon: '💰', label: 'Fees' },
  { to: '/admin/accounting', icon: '📒', label: 'Accounting' },
  { to: '/admin/payroll',    icon: '💼', label: 'Payroll' }
);
NAV.librarian = office({ to: '/admin/library', icon: '📖', label: 'Library' });
NAV.receptionist = office(
  { to: '/admin/front-desk',      icon: '🛎️', label: 'Front Desk' },
  { to: '/admin/attendance/scan', icon: '📷', label: 'Scan Attendance' },
  { to: '/admin/admissions',      icon: '🗂️', label: 'Admissions' },
  { to: '/admin/helpdesk',        icon: '💬', label: 'Helpdesk' }
);
NAV.transport_manager = office({ to: '/admin/transport', icon: '🚌', label: 'Transport' });

// The four pages in the bottom bar on phones
const BAR = {
  super_admin: ['dashboard', 'schools', 'billing'],
  school_admin: ['dashboard', 'students', 'attendance', 'fees'],
  teacher: ['dashboard', 'attendance', 'homework', 'timetable'],
  parent: ['dashboard', 'fees', 'attendance', 'homework'],
  student: ['dashboard', 'homework', 'timetable', 'results'],
  accountant: ['dashboard', 'fees', 'accounting', 'payroll'],
  librarian: ['dashboard', 'library', 'notices'],
  receptionist: ['dashboard', 'front-desk', 'attendance/scan', 'admissions'],
  transport_manager: ['dashboard', 'transport', 'notices']
};
const SHORT = { "Child's Attendance": 'Attendance', 'My Attendance': 'Attendance', 'Fee Status': 'Fees', 'My Fees': 'Fees', 'My Results': 'Results', 'Take Attendance': 'Attendance', 'Scan Attendance': 'Scan', Dashboard: 'Home' };
export const barItems = (role) => {
  const all = (NAV[role] || []).flatMap(s => s.items);
  return (BAR[role] || []).map(p => all.find(i => i.to.endsWith(`/${p}`))).filter(Boolean).map(i => ({ ...i, label: SHORT[i.label] || i.label }));
};

// Addresses that are also the start of another menu entry
export const EXACT = ['/admin/students', '/admin/attendance'];
