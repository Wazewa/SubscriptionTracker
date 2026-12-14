import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import PasswordRecoveryScreen, { type RecoveryStatus } from '../components/PasswordRecoveryScreen';
import { hasRecoveryToken, type ResetPasswordValues } from '../auth/recovery';
import { createRecoveryApi, RecoveryApiError } from '../auth/recoveryApi';
import { useAuth } from '../auth/AuthProvider';

function RecoveryRequest({ kind, search }: { kind: 'forgot' | 'reset'; search: string }) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const tokenPresent = hasRecoveryToken(search);
  const [status, setStatus] = useState<RecoveryStatus>(kind === 'reset' ? tokenPresent ? 'checking' : 'invalid' : 'idle');
  const [linkReady, setLinkReady] = useState(kind === 'forgot');
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (kind !== 'reset' || !tokenPresent) return;
    const active = new AbortController();
    controller.current = active;
    setLinkReady(false); setStatus('checking'); setMessage('');
    const api = createRecoveryApi(import.meta.env.VITE_API_BASE_URL || '/api');
    api.validateToken(new URLSearchParams(search).get('token') || '', active.signal).then(() => {
      if (!active.signal.aborted) { setLinkReady(true); setStatus('idle'); }
    }).catch(error => {
      if (active.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : 'Не удалось проверить ссылку. Попробуйте позже.');
      setStatus(error instanceof RecoveryApiError && error.invalidToken ? 'invalid' : 'check-error');
    });
    return () => active.abort();
  }, [kind, search, tokenPresent, attempt]);

  async function submit(values: { email: string } | ResetPasswordValues) {
    if (!linkReady || pending.current || status === 'invalid' || status === 'success') return;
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
      if (error instanceof RecoveryApiError && error.invalidToken) { setLinkReady(false); setStatus('invalid'); }
      else { setMessage(error instanceof Error ? error.message : 'Не удалось выполнить запрос. Попробуйте позже.'); setStatus('error'); }
    } finally { if (controller.current === active) pending.current = false; }
  }
  return <PasswordRecoveryScreen kind={kind} status={status} errorMessage={message} protectEmailDraft={kind === 'forgot'}
    onRetryCheck={() => { setStatus('checking'); setAttempt(value => value + 1); }} onSubmit={values => void submit(values)} />;
}

export default function PasswordRecovery({ kind }: { kind: 'forgot' | 'reset' }) {
  const { search } = useLocation();
  return <main className="recovery-page"><RecoveryRequest key={kind + search} kind={kind} search={search} /></main>;
}
