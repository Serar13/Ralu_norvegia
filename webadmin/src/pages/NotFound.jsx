import { Link } from 'react-router-dom';
import { useI18n } from '../context/I18nContext.jsx';

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="login-wrap">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <div className="empty-emoji">🧭</div>
        <h1>404</h1>
        <p className="sub">{t('notFound.subtitle')}</p>
        <Link to="/" className="btn btn-primary" style={{ width: '100%' }}>
          {t('notFound.back')}
        </Link>
      </div>
    </div>
  );
}
