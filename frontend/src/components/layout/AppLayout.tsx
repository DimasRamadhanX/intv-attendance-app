import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { USER_ROLES } from '../../constants/roles';
import { APP_ROUTES, NAV_ITEMS } from '../../constants/routes';
import { useAuth } from '../../context/AuthContext';

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) {
    return null;
  }

  const navItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const shellClassName =
    user.role === USER_ROLES.EMPLOYEE
      ? 'app-shell theme-employee'
      : 'app-shell';

  const handleLogout = () => {
    logout();
    navigate(APP_ROUTES.LOGIN, { replace: true });
  };

  return (
    <div className={shellClassName}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          Intv Attendance
          <small>Sistem Presensi</small>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className="sidebar-link">
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <strong>{user.employeeName || user.email}</strong>
            {user.employeeName && <div>{user.email}</div>}
            <span className="role-badge">{user.role}</span>
          </div>
          <button type="button" className="logout-button" onClick={handleLogout}>
            Keluar
          </button>
        </div>
      </aside>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}

