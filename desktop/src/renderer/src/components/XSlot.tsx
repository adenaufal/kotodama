// A place in the layout where a native x.com view (WebContentsView) sits.
//
// Native views draw above the page, so CSS can't clip or cover them. XSlot
// keeps the view glued to its box and hides it whenever HTML must be on top:
// - while an overlay is open and the slot is not inside it,
// - when the slot is scrolled partly out of a clipping container (data-xclip),
// - when `frozen` is set, or `active` is false.
// While hidden, the slot paints the view's last snapshot so nothing jumps.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Rect, ViewId } from '@shared/ipc';
import { useApp } from '@/lib/store';
import { useInOverlay } from './Overlay';

const SNAPSHOT_EVERY_MS = 6000;

export function XSlot({
  id,
  active = true,
  frozen = false,
  className,
  children,
}: {
  id: ViewId;
  /** False hides the view without a snapshot (e.g. not signed in yet). */
  active?: boolean;
  frozen?: boolean;
  className?: string;
  /** Painted under the view: shows while it loads or is hidden. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inOverlay = useInOverlay();
  const covered = useApp((s) => s.overlay !== null) && !inOverlay;
  const [shot, setShot] = useState<string | null>(null);
  const [clipped, setClipped] = useState(false);
  const live = active && !frozen && !covered;

  // Keep a recent snapshot while live, so hiding never shows an empty box.
  useEffect(() => {
    if (!live || clipped) return;
    let alive = true;
    const take = () =>
      window.koto.views.snapshot(id).then((url) => {
        if (alive && url) setShot(url);
      });
    const first = window.setTimeout(take, 1200);
    const timer = window.setInterval(take, SNAPSHOT_EVERY_MS);
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [id, live, clipped]);

  useLayoutEffect(() => {
    if (!live) {
      if (active) {
        // Freshen the picture before it stands in for the view.
        void window.koto.views.snapshot(id).then((url) => url && setShot(url));
      }
      window.koto.views.place(id, null);
      return;
    }
    let raf = 0;
    let last = '';
    const measure = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const box = clipBox(el);
      const fits =
        r.width > 0 &&
        r.height > 0 &&
        (!box || (r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1));
      if (!fits) {
        if (last !== 'hidden') {
          last = 'hidden';
          setClipped(true);
          window.koto.views.place(id, null);
        }
        return;
      }
      const rect: Rect = { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
      const key = `${rect.x},${rect.y},${rect.width},${rect.height}`;
      if (key !== last) {
        last = key;
        setClipped(false);
        window.koto.views.place(id, rect);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    // A slot can move without resizing (a column added or removed before it, a
    // panel opening beside it), so layout-changing DOM edits, finished
    // transitions and a slow poll re-measure too. Unchanged rects send nothing.
    const ro = new ResizeObserver(schedule);
    if (ref.current) ro.observe(ref.current);
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    const poll = window.setInterval(schedule, 500);
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
    document.addEventListener('transitionend', schedule, true);
    document.addEventListener('animationend', schedule, true);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.clearInterval(poll);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('scroll', schedule, true);
      document.removeEventListener('transitionend', schedule, true);
      document.removeEventListener('animationend', schedule, true);
    };
  }, [id, live, active]);

  useEffect(() => () => window.koto.views.place(id, null), [id]);

  const showShot = !!shot && (!live || clipped);
  return (
    <div ref={ref} className={className ? `xslot ${className}` : 'xslot'}>
      {children}
      {showShot ? <img src={shot} alt="" draggable={false} /> : null}
    </div>
  );
}

function clipBox(el: HTMLElement): DOMRect | null {
  const clip = el.closest<HTMLElement>('[data-xclip]');
  return clip ? clip.getBoundingClientRect() : null;
}
