import React from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Menu } from 'lucide-react';
import NotificationBell from './NotificationBell';
import SessionPicker from './SessionPicker';
import LangSwitch from '../common/LangSwitch';
import { media } from '../../api';
import { ROLE_LABELS, roleBase } from '../../utils/roles';

export default function Topbar({ collapsed, onToggleMobile }) {
  const { user, school } = useSelector(s => s.auth);
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <header className={`topbar ${collapsed ? 'collapsed' : ''}`}>
      <button type="button" className="topbar-menu-btn" onClick={onToggleMobile} aria-label="Open menu"><Menu size={22} /></button>
      <div className="topbar-title" translate="no">{school?.name || 'School ERP'}</div>
      <span className="topbar-date">{today}</span>
      <div className="topbar-right">
        {user?.role === 'school_admin' && <SessionPicker className="in-topbar" />}
        <LangSwitch />
        <NotificationBell />
        <Link to={`${roleBase(user?.role)}/profile`} className="topbar-user" title="Profile & Settings">
          {user?.avatar?.url ? <img src={media(user.avatar.url)} alt="" className="avatar avatar-sm" /> : <span className="avatar avatar-sm" translate="no">{user?.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'U'}</span>}
          <span className="topbar-user-text"><strong translate="no">{user?.name}</strong><small>{ROLE_LABELS[user?.role]}</small></span>
        </Link>
      </div>
    </header>
  );
}
