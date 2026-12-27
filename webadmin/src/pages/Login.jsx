import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';

// Maps common Firebase Auth error codes to friendly Norwegian copy.
function friendlyError(code, t) {
  switch (code) {
    case 'auth/invalid-email':
      return t('login.errors.invalidEmail');
    case 'auth/user-disabled':
      return t('login.errors.disabled');
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return t('login.errors.wrongCredentials');
    case 'auth/too-many-requests':
      return t('login.errors.tooManyRequests');
    default:
      return t('login.errors.generic');
  }
}

export default function Login() {
  const { user, isAdmin, loading, signIn } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Already signed in as an admin? Skip the form.
  if (!loading && user && isAdmin) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { isAdmin: admin } = await signIn(email, password);
      if (admin) {
        navigate('/', { replace: true });
      } else {
        setError(t('login.errors.noAdmin'));
      }
    } catch (err) {
      setError(friendlyError(err?.code, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleSubmit}>
        <img src="/logo.png" alt="Logo" style={{ width: 52, height: 52, borderRadius: 16, marginBottom: 16, objectFit: 'cover' }} />
        <h1>{t('login.title')}</h1>
        <p className="sub">{t('login.subtitle')}</p>

        {error && <div className="alert">{error}</div>}

        <div className="field">
          <label htmlFor="email">{t('login.email')}</label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('login.emailPlaceholder')}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="password">{t('login.password')}</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
        </div>

        <button className="btn btn-primary" type="submit" disabled={submitting} style={{ width: '100%' }}>
          {submitting ? t('login.submitting') : t('login.submit')}
        </button>
      </form>
    </div>
  );
}
