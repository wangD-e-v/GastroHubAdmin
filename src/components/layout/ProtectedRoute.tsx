import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import LoadingSpinner from '../shared/LoadingSpinner/LoadingSpinner';
import { UserRole } from '../../types';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

export default function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { currentUser, userProfile, loading } = useAuth();

  if (loading) return <LoadingSpinner fullPage message="Loading..." />;

  if (!currentUser) return <Navigate to="/login" replace />;

  if (allowedRoles && userProfile && !allowedRoles.includes(userProfile.role)) {
    const redirect = userProfile.role === 'admin' ? '/admin/dashboard' : '/staff/dashboard';
    return <Navigate to={redirect} replace />;
  }

  return <Outlet />;
}
