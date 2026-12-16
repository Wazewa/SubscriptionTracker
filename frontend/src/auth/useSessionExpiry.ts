import { useCallback } from 'react';
import { useLeaveGuard } from '../components/UnsavedChanges';
import { useAuth } from './AuthProvider';

export function useSessionExpiry() {
  const { logout } = useAuth();
  const { expireSession } = useLeaveGuard();
  return useCallback(() => expireSession(logout), [expireSession, logout]);
}
