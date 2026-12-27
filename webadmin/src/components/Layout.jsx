import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../context/I18nContext.jsx';
import { Grid, Users, Calendar, Home, Sparkle, Logout, Box, ShoppingBag, Edit, SettingsIcon, Mail, Tag, Flame } from './Icons.jsx';

const NAV_SHOP = [
  { to: '/', label: 'Oversikt', icon: Grid, end: true, title: 'Butikk oversikt', crumb: 'Nettbutikk' },
  { to: '/products', label: 'Produkter', icon: Box, title: 'Produkter', crumb: 'Nettbutikk' },
  { to: '/orders', label: 'Bestillinger', icon: ShoppingBag, title: 'Bestillinger', crumb: 'Nettbutikk' },
  { to: '/customers', label: 'Kunder', icon: Users, title: 'Kunder', crumb: 'Nettbutikk' },
  { to: '/discounts', label: 'Rabatter & Happy Hour', icon: Tag, title: 'Rabatter & Happy Hour', crumb: 'Nettbutikk' },
  { to: '/loyalty', label: 'Lojalitet & Poeng', icon: Flame, title: 'Lojalitet & Poeng', crumb: 'Nettbutikk' },
];

const NAV_APP = [
  { to: '/app', label: 'App oversikt', icon: Sparkle, title: 'App oversikt', crumb: 'Mobilapp' },
  { to: '/users', label: 'Brukere', icon: Users, title: 'Brukere', crumb: 'Mobilapp' },
  { to: '/templates', label: 'Ukesmaler', icon: Calendar, title: 'Ukesmaler', crumb: 'Mobilapp' },
  { to: '/rooms', label: 'Rom', icon: Home, title: 'Rom', crumb: 'Mobilapp' },
];

const NAV_SITE = [
  { to: '/newsletter', label: 'Nyhetsbrev', icon: Mail, title: 'Nyhetsbrev', crumb: 'Nettsted' },
  { to: '/blog', label: 'Blogg & innhold', icon: Edit, title: 'Blogg & innhold', crumb: 'Nettsted' },
  { to: '/settings', label: 'Innstillinger', icon: SettingsIcon, title: 'Nettstedsinnstillinger', crumb: 'Nettsted' },
];

function initials(nameOrEmail = '') {
  const s = nameOrEmail.trim();
  if (!s) return 'A';
  const parts = s.split(/[\s@.]+/).filter(Boolean);
  return (parts[0]?.[0] ?? 'A').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
}

export default function Layout() {
  const { user, profile, signOut } = useAuth();
  const { t, language, setLanguage, languages } = useI18n();
  const navigate = useNavigate();
  const siteLabels = {
    no: { customers: 'Kunder', discounts: 'Rabatter & Happy Hour', loyalty: 'Lojalitet & Poeng', newsletter: 'Nyhetsbrev', blog: 'Blogg & innhold', settings: 'Innstillinger', site: 'Nettsted' },
    en: { customers: 'Customers', discounts: 'Discounts & Happy Hour', loyalty: 'Loyalty & Points', newsletter: 'Newsletter', blog: 'Blog & content', settings: 'Settings', site: 'Website' },
    ro: { customers: 'Clienți', discounts: 'Reduceri & Happy Hour', loyalty: 'Loialitate & Puncte', newsletter: 'Newsletter', blog: 'Blog și conținut', settings: 'Setări', site: 'Website' },
  }[language] || { customers: 'Kunder', discounts: 'Rabatter & Happy Hour', loyalty: 'Lojalitet & Poeng', newsletter: 'Nyhetsbrev', blog: 'Blogg & innhold', settings: 'Innstillinger', site: 'Nettsted' };
  const navKeys = { '/': 'shopOverview', '/products': 'products', '/orders': 'orders', '/app': 'appOverview', '/users': 'users', '/templates': 'templates', '/rooms': 'rooms' };
  const labelFor = (to) => navKeys[to] ? t(`layout.nav.${navKeys[to]}`) : siteLabels[to.slice(1)];
  const location = useLocation();
  const allNav = [...NAV_SHOP, ...NAV_APP, ...NAV_SITE];
  const current = allNav.find((n) => (n.end ? location.pathname === '/' : location.pathname.startsWith(n.to))) ?? allNav[0];
  const displayName =
    `${profile?.['first name'] ?? ''} ${profile?.['last name'] ?? ''}`.trim() ||
    user?.email ||
    'Admin';

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/logo.png" alt="Logo" style={{ width: 40, height: 40, borderRadius: 12, marginRight: 8, objectFit: 'cover' }} />
          <span>
            Ralu Norvegia
            <small>{t('layout.adminConsole')}</small>
          </span>
        </div>

        <div className="nav-group-label">{t('layout.crumbs.shop')}</div>
        <nav>
          {NAV_SHOP.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon width={19} height={19} />
              {labelFor(to)}
            </NavLink>
          ))}
        </nav>

        <div className="nav-group-label">{t('layout.crumbs.app')}</div>
        <nav>
          {NAV_APP.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon width={19} height={19} />
              {labelFor(to)}
            </NavLink>
          ))}
        </nav>

        <div className="nav-group-label">{siteLabels.site}</div>
        <nav>
          {NAV_SITE.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon width={19} height={19} />
              {labelFor(to)}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <label className="sidebar-language">{t('layout.language')}<select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
          <div className="sidebar-user">
            <span className="avatar">{initials(displayName)}</span>
            <span className="meta">
              <strong>{displayName}</strong>
              <span>{user?.email}</span>
            </span>
          </div>
          <button className="logout-btn" onClick={signOut}>
            <Logout width={18} height={18} /> {t('layout.logout')}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <div className="crumb">{NAV_SHOP.includes(current) ? t('layout.crumbs.shop') : NAV_APP.includes(current) ? t('layout.crumbs.app') : siteLabels.site}</div>
            <h1>{labelFor(current.to)}</h1>
          </div>
          <div className="mobile-admin-nav"><select className="input" aria-label={t('layout.menu')} value={current.to} onChange={(e) => navigate(e.target.value)}>{allNav.map((n) => <option key={n.to} value={n.to}>{labelFor(n.to)}</option>)}</select><select className="input" aria-label={t('layout.language')} value={language} onChange={(e) => setLanguage(e.target.value)}>{languages.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select><button className="icon-btn" type="button" title={t('layout.logout')} aria-label={t('layout.logout')} onClick={signOut}><Logout /></button></div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
