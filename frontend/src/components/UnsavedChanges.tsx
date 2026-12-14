import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import DashboardModal from './DashboardModal';
import { markSessionExpired } from '../auth/session';

function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

const Guard = createContext({
  setDirty: (_dirty: boolean, _keepOnSessionExpiry?: boolean) => {},
  confirmLeave: (action: () => void) => action(),
  expireSession: (logout: () => void) => logout(),
  sessionExpired: false,
  isSessionExpired: (): boolean => false,
});

export function useLeaveGuard() {
  return useContext(Guard);
}

export function useUnsavedChanges(dirty: boolean, keepOnSessionExpiry = false) {
  const { setDirty } = useLeaveGuard();
  useLayoutEffect(() => {
    setDirty(dirty, keepOnSessionExpiry);
    return () => setDirty(false);
  }, [dirty, keepOnSessionExpiry, setDirty]);
}

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const currentLocation = useRef(location);
  const dirty = useRef(false);
  const keepDraft = useRef(false);
  const expiry = useRef<{ key: string; logout: (() => void) | null } | null>(null);
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const [showExpiry, setShowExpiry] = useState(false);
  const [action, setAction] = useState<(() => void) | null>(null);
  const sessionExpired = expiredKey === location.key;
  const isSessionExpired = useCallback(() => expiry.current !== null, []);
  useLayoutEffect(() => {
    currentLocation.current = location;
    if (expiry.current && expiry.current.key !== location.key) {
      expiry.current = null;
      setExpiredKey(null);
      setShowExpiry(false);
    }
  }, [location]);
  const setDirty = useCallback((value: boolean, keepOnSessionExpiry = false) => {
    dirty.current = value;
    keepDraft.current = value && keepOnSessionExpiry;
    if (value) window.addEventListener('beforeunload', beforeUnload);
    else {
      window.removeEventListener('beforeunload', beforeUnload);
      setAction(null);
    }
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (dirty.current && currentLocation.pathname !== nextLocation.pathname) ||
    (Boolean(expiry.current?.logout) && currentLocation.key !== nextLocation.key));
  const expireSession = useCallback((logout: () => void) => {
    if (expiry.current) return;
    const { key } = currentLocation.current;
    if (keepDraft.current) {
      expiry.current = { key, logout };
      markSessionExpired();
      setExpiredKey(key);
      setShowExpiry(true);
      setAction(null);
    } else {
      expiry.current = { key, logout: null };
      setDirty(false);
      logout();
    }
  }, [setDirty]);

  function confirmLeave(next: () => void) {
    if (dirty.current) setAction(() => next);
    else next();
  }
  function stay() {
    setShowExpiry(false);
    setAction(null);
    blocker.reset?.();
  }
  function leave() {
    if (sessionExpired) {
      const pendingExpiry = expiry.current;
      if (!pendingExpiry?.logout) return;
      const { logout } = pendingExpiry;
      pendingExpiry.logout = null;
      const { pathname, search } = location;
      setShowExpiry(false);
      setDirty(false);
      blocker.reset?.();
      logout();
      navigate('/login', { replace: true, state: { from: pathname + search } });
      return;
    }
    setAction(null);
    if (blocker.state === 'blocked') blocker.proceed();
    else action?.();
  }
  const expiryDialog = sessionExpired && showExpiry;
  const buttonFeedback = expiryDialog ? 'auth-action-feedback'
    : 'transition focus:outline-none focus:ring-2 focus:ring-[#389f6b] focus:ring-offset-2';
  return <Guard.Provider value={{ setDirty, confirmLeave, expireSession, sessionExpired, isSessionExpired }}>
    {children}
    {(expiryDialog || blocker.state === 'blocked' || action) && <DashboardModal titleId="leave-form-title" onClose={stay}>
      <div className="space-y-6 px-3 py-6 sm:px-6">
        <h2 id="leave-form-title" tabIndex={-1} className="text-center text-xl font-bold">{expiryDialog ? 'Сессия истекла' : 'Вы уверены, что хотите уйти?'}</h2>
        {expiryDialog && <p className="text-center">При выходе из аккаунта несохранённые изменения будут потеряны</p>}
        {sessionExpired && !expiryDialog && <p className="text-center">Сессия истекла. Несохранённые изменения будут потеряны, и вам потребуется войти в аккаунт заново.</p>}
        <div className="flex justify-center gap-3">
          <button type="button" className={`rounded-full bg-[#389f6b] px-5 py-3 font-semibold text-white hover:bg-[#2e8c5c] ${buttonFeedback}`} onClick={stay}>Остаться</button>
          <button type="button" className={`rounded-full border border-[#389f6b] px-5 py-3 font-semibold text-[#285d25] hover:bg-[#f0faf4] ${buttonFeedback}`} onClick={leave}>{expiryDialog ? 'Выйти' : 'Уйти'}</button>
        </div>
      </div>
    </DashboardModal>}
  </Guard.Provider>;
}
