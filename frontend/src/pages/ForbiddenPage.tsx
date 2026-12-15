import { Link } from 'react-router-dom';
import { APP_ROUTES } from '../constants/routes';

export function ForbiddenPage() {
  return (
    <div className="forbidden-page">
      <h1>403</h1>
      <p>Akses ditolak. Role Anda tidak diizinkan membuka halaman ini.</p>
      <Link to={APP_ROUTES.HOME}>Kembali ke beranda</Link>
    </div>
  );
}
