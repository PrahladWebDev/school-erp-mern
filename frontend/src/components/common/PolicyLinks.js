import React from 'react';
import { Link } from 'react-router-dom';

const LINKS = [['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/refunds', 'Refunds'], ['/contact', 'Contact']];

export default function PolicyLinks() {
  return <nav className="policy-links" aria-label="Policies">{LINKS.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}</nav>;
}
