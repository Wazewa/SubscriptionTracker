import { useLocation } from 'react-router-dom';
import PasswordRecoveryScreen from '../components/PasswordRecoveryScreen';
import { hasRecoveryToken } from '../auth/recovery';

export default function PasswordRecovery({ kind }: { kind: 'forgot' | 'reset' }) {
  const { search } = useLocation();
  // No guessed API calls or local success. Token validity must be checked by the backend.
  const status = kind === 'reset' && !hasRecoveryToken(search) ? 'invalid' : 'unavailable';
  return <main className="recovery-page"><PasswordRecoveryScreen kind={kind} status={status} /></main>;
}
