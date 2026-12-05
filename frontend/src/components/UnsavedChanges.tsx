import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import DashboardModal from './DashboardModal';

function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

const Guard = createContext({
  setDirty: (_dirty: boolean) => {},
  confirmLeave: (action: () => void) => action(),
});

export function useLeaveGuard() {
  return useContext(Guard);
}

export function useUnsavedChanges(dirty: boolean) {
  const { setDirty } = useLeaveGuard();
  useLayoutEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const dirty = useRef(false);
  const [action, setAction] = useState<(() => void) | null>(null);
  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
    if (value) window.addEventListener('beforeunload', beforeUnload);
    else {
      window.removeEventListener('beforeunload', beforeUnload);
      setAction(null);
    }
  }, []);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty.current && currentLocation.pathname !== nextLocation.pathname);

  function confirmLeave(next: () => void) {
    if (dirty.current) setAction(() => next);
    else next();
  }
  function stay() {
    setAction(null);
    blocker.reset?.();
  }
  function leave() {
    setAction(null);
    if (blocker.state === 'blocked') blocker.proceed();
    else action?.();
  }
  return <Guard.Provider value={{ setDirty, confirmLeave }}>
    {children}
    {(blocker.state === 'blocked' || action) && <DashboardModal titleId="leave-form-title" onClose={stay}>
      <div className="space-y-6 px-3 py-6 sm:px-6">
        <h2 id="leave-form-title" tabIndex={-1} className="text-center text-xl font-bold">Вы уверены, что хотите уйти?</h2>
        <div className="flex justify-center gap-3">
          <button type="button" className="rounded-full bg-[#389f6b] px-5 py-3 font-semibold text-white transition hover:bg-[#2e8c5c] focus:outline-none focus:ring-2 focus:ring-[#389f6b] focus:ring-offset-2" onClick={stay}>Остаться</button>
          <button type="button" className="rounded-full border border-[#389f6b] px-5 py-3 font-semibold text-[#285d25] transition hover:bg-[#f0faf4] focus:outline-none focus:ring-2 focus:ring-[#389f6b] focus:ring-offset-2" onClick={leave}>Уйти</button>
        </div>
      </div>
    </DashboardModal>}
  </Guard.Provider>;
}
