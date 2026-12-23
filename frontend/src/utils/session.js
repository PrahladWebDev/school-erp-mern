// Looking at an old session (school admin only). The choice lives in this
// browser tab: sent with every request, forgotten on logout or closing the tab.
import { todayStr } from './helpers';

const KEY = 'viewSession';
export const viewedYear = () => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } };
export const forgetSession = () => { try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ } };

// The whole app reads school.currentAcademicYear, so in an old session that is
// the old year. The real one stays in realYear.
export const withSession = (school, user) => {
  const year = viewedYear();
  if (!year || !school) return school;
  if (user?.role !== 'school_admin' || year >= school.currentAcademicYear) { forgetSession(); return school; }
  return { ...school, currentAcademicYear: year, realYear: school.currentAcademicYear, oldSession: true };
};

// Pages that have a past: the rest belong to today only
const OLD_PAGES = /^\/admin\/(dashboard|calendar|students(\/[a-f\d]{24})?|classes|staff-attendance|payroll|timetable|attendance(\/report)?|homework|leaves|exams(\/[a-f\d]{24}\/marks)?|results|final-report|fees(\/collect(\/[a-f\d]{24})?)?|accounting|scholarships|profile)$/;
export const hasPast = (path) => OLD_PAGES.test(path.replace(/\/$/, ''));

// A full reload, so no page keeps numbers of the other session
export const openSession = (year, current) => {
  if (year && year !== current) sessionStorage.setItem(KEY, year); else forgetSession();
  const { pathname } = window.location;
  window.location.assign(hasPast(pathname) ? pathname : '/admin/dashboard');
};

const pad = (n) => String(n).padStart(2, '0');
// First and last day of the session shown, as YYYY-MM-DD
export const sessionDates = (school) => {
  const y = parseInt(school?.currentAcademicYear, 10), m = school?.academicStartMonth || 4;
  const last = new Date(Date.UTC(y + 1, m - 1, 0));
  return { from: `${y}-${pad(m)}-01`, to: `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}` };
};
// "Today" for date boxes: the last day of an old session
export const sessionDay = (school) => (school?.oldSession ? sessionDates(school).to : todayStr());
