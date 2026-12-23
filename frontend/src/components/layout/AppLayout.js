import React, { useCallback, useEffect, useRef } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { toggleSidebar, toggleMobileSidebar, closeMobileSidebar, setSidebarCollapsed } from '../../store/slices/uiSlice';
import { loadAppSettings } from '../../pages/shared/ProfileSettingsPage';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import BottomNav from './BottomNav';
import { watchTables } from '../../utils/stackTables';
import ForcePasswordChange from './ForcePasswordChange';
import LockedScreen from './LockedScreen';

export default function AppLayout() {
  const dispatch = useDispatch();
  const { user, school } = useSelector(s => s.auth);
  const sub = school?.subscription;
  const { sidebarCollapsed, mobileSidebarOpen } = useSelector(s => s.ui);

  // Apply compact sidebar setting from user's app settings on mount
  useEffect(() => {
    const settings = loadAppSettings();
    if (settings.compactSidebar) {
      dispatch(setSidebarCollapsed(true));
    }
  }, [dispatch]);

  // A callback ref, because the page area is missing while a password or lock screen shows
  const stop = useRef();
  const main = useCallback(el => { stop.current?.(); stop.current = el ? watchTables(el) : null; }, []);
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  if (user?.mustChangePassword) return <ForcePasswordChange />;

  if (sub?.locked) return <LockedScreen />;

  return (
    <div className="app-layout">
      {/* Mobile overlay */}
      <div
        className={`sidebar-overlay ${mobileSidebarOpen ? 'visible' : ''}`}
        onClick={() => dispatch(closeMobileSidebar())}
      />

      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onClose={() => dispatch(closeMobileSidebar())}
        onToggle={() => dispatch(toggleSidebar())}
      />

      <div className={`main-content ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <Topbar
          collapsed={sidebarCollapsed}
          onToggleMobile={() => dispatch(toggleMobileSidebar())}
        />
        <main className="page-content" ref={main}>
          {['expiring', 'grace'].includes(sub?.status) && (
            <div className={`note note-${sub.status === 'grace' ? 'danger' : 'warning'}`}>
              {sub.status === 'grace' ? 'The subscription has expired. The school will be locked soon.' : `The subscription ends in ${sub.daysLeft} days.`} <Link to="/admin/subscription">Renew</Link>
            </div>
          )}
          <Outlet />
        </main>
      </div>
      <BottomNav onMenu={() => dispatch(toggleMobileSidebar())} />
    </div>
  );
}
