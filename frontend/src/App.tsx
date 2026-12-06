import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { UnsavedChangesProvider } from './components/UnsavedChanges';
import AppLayout from './components/AppLayout';
import Login from './pages/Login';
import PasswordRecovery from './pages/PasswordRecovery';
import VkCallback from './pages/VkCallback';
import Register from './pages/Register';
import Settings from './pages/Settings';
import SubscriptionsPage from './pages/SubscriptionsPage';
import Dashboard from './pages/Dashboard';
import NewSubscription from './pages/NewSubscription';
import EditSubscription from './pages/EditSubscription';
import { ToastProvider } from './notifications/ToastProvider';

const PasswordRecoveryPreview = import.meta.env.DEV ? lazy(() => import('./pages/PasswordRecoveryPreview')) : null;

function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p role="status" className="p-8">Проверяем сессию…</p>;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
}

function PublicRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  useEffect(() => {
    document.title = `${location.pathname === '/register' ? 'Регистрация' : 'Вход'} — Трекер подписок`;
  }, [location.pathname]);
  if (loading) return <p role="status" className="p-8">Проверяем сессию…</p>;
  return user ? <Navigate to="/dashboard" replace /> : <Outlet />;
}

const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<AuthProvider><UnsavedChangesProvider><Outlet /></UnsavedChangesProvider></AuthProvider>}>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    <Route path="/auth/vk/callback" element={<VkCallback />} />
    <Route element={<PublicRoute />}>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
    </Route>
    <Route element={<ProtectedRoute />}>
      <Route element={<ToastProvider><AppLayout /></ToastProvider>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/subscriptions" element={<SubscriptionsPage />} />
        <Route path="/subscriptions/new" element={<NewSubscription />} />
        <Route path="/subscriptions/:id/edit" element={<EditSubscription />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Route>
));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/auth/vk/callback" element={<VkCallback />} />
          <Route path="/forgot-password" element={<PasswordRecovery kind="forgot" />} />
          <Route path="/reset-password" element={<PasswordRecovery kind="reset" />} />
          {PasswordRecoveryPreview && <Route path="/dev/password-recovery" element={<Suspense fallback={<p role="status">Загрузка предпросмотра…</p>}><PasswordRecoveryPreview /></Suspense>} />}
          <Route element={<PublicRoute />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route element={<ToastProvider><AppLayout /></ToastProvider>}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/subscriptions" element={<SubscriptionsPage />} />
              <Route path="/subscriptions/new" element={<NewSubscription />} />
              <Route path="/subscriptions/:id/edit" element={<EditSubscription />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
