import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import PasswordRecoveryScreen, { type RecoveryStatus } from '../components/PasswordRecoveryScreen';
import { hasRecoveryToken, type ResetPasswordValues } from '../auth/recovery';
import { createRecoveryApi, RecoveryApiError } from '../auth/recoveryApi';
import { useAuth } from '../auth/AuthProvider';

function RecoveryRequest({ kind, search }: { kind: 'forgot' | 'reset'; search: string }) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [status, setStatus] = useState<RecoveryStatus>(kind === 'reset' && !hasRecoveryToken(search) ? 'invalid' : 'idle');
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function submit(values: { email: string } | ResetPasswordValues) {
    if (pending.current || status === 'invalid' || status === 'success') return;
    pending.current = true;
    const active = new AbortController();
    controller.current = active;
    setMessage(''); setStatus('pending');
    try {
      const api = createRecoveryApi(import.meta.env.VITE_API_BASE_URL || '/api');
      if (kind === 'forgot' && 'email' in values) {
        await api.requestReset(values.email, active.signal);
        if (!active.signal.aborted) setStatus('success');
      } else if (kind === 'reset' && 'newPassword' in values) {
        await api.resetPassword(new URLSearchParams(search).get('token') || '', values.newPassword, active.signal);
        if (active.signal.aborted) return;
        logout();
        navigate('/login', { replace: true, state: { notice: 'Пароль изменён. Войдите с новым паролем.' } });
      }
    } catch (error) {
      if (active.signal.aborted) return;
      if (error instanceof RecoveryApiError && error.invalidToken) setStatus('invalid');
      else { setMessage(error instanceof Error ? error.message : 'Не удалось выполнить запрос. Попробуйте позже.'); setStatus('error'); }
    } finally { if (controller.current === active) pending.current = false; }
  }
  return <PasswordRecoveryScreen kind={kind} status={status} errorMessage={message} onSubmit={values => void submit(values)} />;
}

export default function PasswordRecovery({ kind }: { kind: 'forgot' | 'reset' }) {
  const { search } = useLocation();
  return <main className="recovery-page"><RecoveryRequest key={kind + search} kind={kind} search={search} /></main>;
}
