import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { closeOverlay, get, useApp } from '@/lib/store';

const InOverlay = createContext(false);

/** True inside an open overlay. XSlots outside one freeze while it is open. */
export function useInOverlay(): boolean {
  return useContext(InOverlay);
}

const closers = new Map<string, () => void>();

/** Close the open overlay the way it wants to be closed (Esc, scrim click). */
export function dismissOverlay(): void {
  const id = get().overlay?.id;
  if (!id) return;
  const close = closers.get(id);
  if (close) close();
  else closeOverlay();
}

/**
 * An overlay from the prototype: `center` is a dialog on a scrim, `top` puts it
 * near the top (command palette), `clear` is a transparent click-catcher for
 * popovers. Only the overlay whose id is open renders.
 */
export function Overlay({
  id,
  variant = 'center',
  onClose,
  children,
}: {
  id: string;
  variant?: 'center' | 'top' | 'clear';
  onClose?: () => void;
  children: ReactNode;
}) {
  const open = useApp((s) => s.overlay?.id === id);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onClose) return;
    closers.set(id, onClose);
    return () => {
      if (closers.get(id) === onClose) closers.delete(id);
    };
  }, [id, onClose]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      const target = root.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? root.querySelector<HTMLElement>('input, textarea, select, button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
      target?.focus();
    }
    return () => {
      if (before && document.contains(before)) before.focus();
    };
  }, [open]);

  if (!open) return null;
  const cls = variant === 'top' ? 'overlay top' : variant === 'clear' ? 'overlay clear' : 'overlay';
  return (
    <InOverlay.Provider value>
      <div
        ref={ref}
        className={cls}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) dismissOverlay();
        }}
      >
        {children}
      </div>
    </InOverlay.Provider>
  );
}
