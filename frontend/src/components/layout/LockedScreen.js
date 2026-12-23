import React from 'react';
import { Icon } from '../common/Icon';
import { useDispatch, useSelector } from 'react-redux';
import { logoutUser } from '../../store/slices/authSlice';
import SubscriptionPage from '../../pages/admin/SubscriptionPage';

// Shown to everyone in a school whose subscription has expired
export default function LockedScreen() {
  const dispatch = useDispatch();
  const { user, school } = useSelector(s => s.auth);
  const admin = user?.role === 'school_admin';
  return (
    <div style={{ minHeight: '100vh', padding: 24, background: 'var(--gray-50)' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        <div className="card mb-4" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: '2.5rem' }}><Icon e="🔒" size={16} /></div>
          <h1 style={{ fontSize: '1.3rem', margin: '8px 0' }}>The school's subscription has expired</h1>
          <p style={{ color: 'var(--gray-500)' }}>{admin ? 'Renew to open the school again. All your data is safe.' : 'Please contact the school office. All data is safe.'}</p>
          <p translate="no"><strong>{school?.name}</strong></p>
          <button className="btn btn-ghost" onClick={() => dispatch(logoutUser())}>Log Out</button>
        </div>
        {admin && <SubscriptionPage />}
      </div>
    </div>
  );
}
