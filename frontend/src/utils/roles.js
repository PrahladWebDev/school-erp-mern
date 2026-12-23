// One place for what each role is called, its colour, home page and office pages

export const OFFICE_ROLES = ['accountant', 'librarian', 'receptionist', 'transport_manager'];
export const isOffice = (role) => OFFICE_ROLES.includes(role);

export const ROLE_LABELS = {
  super_admin: 'Super Admin', school_admin: 'School Admin', teacher: 'Teacher', parent: 'Parent', student: 'Student',
  accountant: 'Accountant', librarian: 'Librarian', receptionist: 'Receptionist', transport_manager: 'Transport Manager'
};
export const ROLE_COLORS = {
  super_admin: '#f5a623', school_admin: '#16a34a', teacher: '#0284c7', parent: '#7c3aed', student: '#dc2626',
  accountant: '#0d9488', librarian: '#9333ea', receptionist: '#db2777', transport_manager: '#ea580c'
};

// First part of every address for this role. Office staff share the /admin pages.
export const roleBase = (role) => ({
  super_admin: '/super-admin', school_admin: '/admin', teacher: '/teacher', parent: '/parent', student: '/student'
}[role] || (isOffice(role) ? '/admin' : ''));
export const homePath = (role) => (roleBase(role) ? `${roleBase(role)}/dashboard` : '/login');

// Office staff open only these pages. The server checks every request as well.
const SHARED = ['/admin/dashboard', '/admin/calendar', '/admin/notices', '/admin/notifications', '/admin/profile'];
const OFFICE_PAGES = {
  accountant: ['/admin/fees', '/admin/accounting', '/admin/payroll'],
  librarian: ['/admin/library'],
  receptionist: ['/admin/admissions', '/admin/students/add', '/admin/front-desk', '/admin/helpdesk', '/admin/attendance/scan'],
  transport_manager: ['/admin/transport']
};
export const canOpen = (role, path) => !isOffice(role) ||
  [...SHARED, ...OFFICE_PAGES[role]].some(p => path === p || path.startsWith(`${p}/`));
