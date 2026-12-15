import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { USER_ROLES } from './constants/roles';
import { APP_ROUTES } from './constants/routes';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AttendancePage } from './pages/AttendancePage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { ForbiddenPage } from './pages/ForbiddenPage';
import { LoginPage } from './pages/LoginPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { SchedulesPage } from './pages/SchedulesPage';
import { ShiftsPage } from './pages/ShiftsPage';

function HomeRedirect() {
  const { user } = useAuth();
  return (
    <Navigate
      to={user?.role === USER_ROLES.HR_ADMIN ? APP_ROUTES.MONITORING : APP_ROUTES.ATTENDANCE}
      replace
    />
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path={APP_ROUTES.LOGIN} element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path={APP_ROUTES.FORBIDDEN} element={<ForbiddenPage />} />
            <Route element={<AppLayout />}>
              <Route path={APP_ROUTES.HOME} element={<HomeRedirect />} />
              <Route element={<ProtectedRoute allowedRoles={[USER_ROLES.EMPLOYEE]} />}>
                <Route path={APP_ROUTES.ATTENDANCE} element={<AttendancePage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={[USER_ROLES.HR_ADMIN]} />}>
                <Route path={APP_ROUTES.MONITORING} element={<MonitoringPage />} />
                <Route path={APP_ROUTES.SCHEDULES} element={<SchedulesPage />} />
                <Route path={APP_ROUTES.EMPLOYEES} element={<EmployeesPage />} />
                <Route path={APP_ROUTES.SHIFTS} element={<ShiftsPage />} />
                <Route path={APP_ROUTES.DEPARTMENTS} element={<DepartmentsPage />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to={APP_ROUTES.HOME} replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;