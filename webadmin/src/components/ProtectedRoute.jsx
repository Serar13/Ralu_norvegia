import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import { Logout } from './Icons.jsx';

// Gate for admin-only routes. Three outcomes:
//  1. still resolving auth/profile      -> full-screen loader
//  2. not signed in                     -> redirect to /login
//  3. signed in but not an admin        -> "access denied" screen
export default function ProtectedRoute({ children }) {
  const { user, isAdmin, loading, signOut } = useAuth();
  const { t } = useI18n();

  if (loading) {
    return (
      <div className="center-state" style={{ minHeight: '100vh' }}>
        <div>
          <div className="spinner" />
          <p>{t('protected.checkingAccess')}</p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (!isAdmin) {
    return (
      <div className="login-wrap">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <div className="empty-emoji">🔒</div>
          <h1>{t('protected.noAdminTitle')}</h1>
          <p className="sub">
            {t('protected.noAdminBody', { email: user.email })}
          </p>
          <button className="btn btn-ghost" onClick={signOut} style={{ width: '100%' }}>
            <Logout width={18} height={18} /> {t('layout.logout')}
          </button>
        </div>
      </div>
    );
  }

  return children;
}
