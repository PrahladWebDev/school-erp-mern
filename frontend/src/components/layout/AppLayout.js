import React, { useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { toggleSidebar, toggleMobileSidebar, closeMobileSidebar, setSidebarCollapsed } from '../../store/slices/uiSlice';
import { loadAppSettings } from '../../pages/shared/ProfileSettingsPage';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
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
      />

      <div className={`main-content ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <Topbar
          collapsed={sidebarCollapsed}
          onToggleSidebar={() => dispatch(toggleSidebar())}
          onToggleMobile={() => dispatch(toggleMobileSidebar())}
        />
        <main className="page-content fade-in">
          {['expiring', 'grace'].includes(sub?.status) && (
            <div className={`note note-${sub.status === 'grace' ? 'danger' : 'warning'}`}>
              {sub.status === 'grace' ? 'The subscription has expired. The school will be locked soon.' : `The subscription ends in ${sub.daysLeft} days.`} <Link to="/admin/subscription">Renew</Link>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
