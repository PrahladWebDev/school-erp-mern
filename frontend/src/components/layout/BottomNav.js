import React from 'react';
import { NavLink } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Menu } from 'lucide-react';
import { Icon } from '../common/Icon';
import { barItems, EXACT } from '../../utils/nav';

// Phones only: the pages each person opens every day, under the thumb
export default function BottomNav({ onMenu }) {
  const role = useSelector(s => s.auth.user?.role);
  return (
    <nav className="bottom-nav" aria-label="Main pages">
      {barItems(role).map(i => (
        <NavLink key={i.to} to={i.to} end={EXACT.includes(i.to)} className={({ isActive }) => (isActive ? 'active' : '')}><Icon e={i.icon} size={21} /><span>{i.label}</span></NavLink>
      ))}
      <button type="button" onClick={onMenu}><Menu size={21} aria-hidden="true" /><span>Menu</span></button>
    </nav>
  );
}
