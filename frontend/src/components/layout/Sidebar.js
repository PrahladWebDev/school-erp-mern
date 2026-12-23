import React, { useState } from 'react';
import { media } from '../../api';
import { NavLink, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { logoutUser } from '../../store/slices/authSlice';
import { Icon } from '../common/Icon';
import SessionPicker from './SessionPicker';
import { hasPast } from '../../utils/session';
import { NAV, EXACT } from '../../utils/nav';
import { ROLE_LABELS, roleBase } from '../../utils/roles';
import { t } from '../../utils/i18n';

export default function Sidebar({ collapsed, mobileOpen, onClose, onToggle }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user, school } = useSelector(s => s.auth);
  const [query, setQuery] = useState('');

  const all = NAV[user?.role] || [];
  // An old session shows only the pages that have old records
  const sections = !school?.oldSession ? all : all.map(s => ({ ...s, items: s.items.filter(i => hasPast(i.to)) })).filter(s => s.items.length);
  const initials = user?.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'U';
  const schoolName = school?.name || user?.schoolCode || 'School ERP';
  const many = sections.reduce((n, s) => n + s.items.length, 0) > 10;

  // Find a page by its English or Hindi name
  const q = query.trim().toLowerCase();
  const shown = !q ? sections : [{ section: 'Pages', items: sections.flatMap(s => s.items).filter(i => `${i.label} ${t(i.label)}`.toLowerCase().includes(q)) }];

  const close = () => { setQuery(''); onClose?.(); };
  const handleLogout = async () => {
    await dispatch(logoutUser());
    toast.success('Logged out successfully');
    navigate('/login');
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Menu">
      <div className="sidebar-logo">
        {school?.logo?.url
          ? <img src={media(school.logo.url)} alt="" className="sidebar-logo-img" />
          : <div className="sidebar-logo-img" translate="no">{schoolName.charAt(0)}</div>}
        <div className="sidebar-logo-text">
          <div className="sidebar-logo-name" translate="no" title={schoolName}>{schoolName}</div>
          {user?.role === 'school_admin' && <SessionPicker className="in-menu" />}
          <div className={`sidebar-logo-sub ${user?.role === 'school_admin' ? 'desktop-only' : ''}`}>{school?.currentAcademicYear ? <><span>Session</span> {school.currentAcademicYear}</> : 'All schools'}</div>
        </div>
        <button type="button" className="sidebar-close" onClick={onClose} aria-label="Close menu"><X size={20} /></button>
      </div>

      {many && (
        <label className="sidebar-search">
          <Search size={16} aria-hidden="true" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a page" aria-label="Find a page" />
        </label>
      )}

      <nav className="sidebar-nav">
        {shown.map(section => (
          <div key={section.section} className="nav-group">
            <div className="nav-section-label">{section.section}</div>
            {section.items.map(item => (
              <NavLink key={item.to} to={item.to} end={EXACT.includes(item.to)} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} title={collapsed ? item.label : undefined} onClick={close}>
                <Icon e={item.icon} size={18} className="nav-item-icon" />
                <span className="nav-item-text">{item.label}</span>
              </NavLink>
            ))}
            {q && !section.items.length && <p className="nav-none">No page found</p>}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-user" onClick={() => { close(); navigate(`${roleBase(user?.role)}/profile`); }} title="Profile & Settings">
          {user?.avatar?.url ? <img src={media(user.avatar.url)} alt="" className="avatar avatar-sm" /> : <span className="avatar avatar-sm" translate="no">{initials}</span>}
          <span className="sidebar-user-info">
            <span className="sidebar-user-name" translate="no">{user?.name}</span>
            <span className="sidebar-user-role">{ROLE_LABELS[user?.role]}</span>
          </span>
        </button>
        <button type="button" className="sidebar-icon-btn sidebar-logout" onClick={handleLogout} title="Logout" aria-label="Logout"><Icon e="⏻" /></button>
        <button type="button" className="sidebar-icon-btn sidebar-collapse" onClick={onToggle} title="Toggle sidebar" aria-label="Toggle sidebar">{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
      </div>
    </aside>
  );
}
