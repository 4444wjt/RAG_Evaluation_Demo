import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Icon } from './Icon';
import './section-outline.css';

export type OutlineEntry = { id: string; label: string; children?: OutlineEntry[] };

/** The main router owns the URL hash. A section jump stays inside the current view. */
export function jumpToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  for (let details = target.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
    details.open = true;
  }
  if (!target.matches('[tabindex],button,a[href],input,select,textarea,summary')) target.tabIndex = -1;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  target.focus({ preventScroll: true });
}

export function SectionOutline({ entries, variant = 'bar' }: { entries: OutlineEntry[]; variant?: 'bar' | 'rail' }) {
  const navRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const listId = useId();
  const ids = useMemo(() => entries.flatMap(entry => [entry.id, ...(entry.children ?? []).map(child => child.id)]), [entries]);
  const [active, setActive] = useState(ids[0]);
  const [folded, setFolded] = useState(false);
  const selected = ids.includes(active) ? active : ids[0];

  useLayoutEffect(() => {
    const nav = navRef.current;
    const scope = nav?.parentElement;
    if (!nav || !scope) return;
    let frame = 0;
    let previousOffset = -1;
    const update = () => {
      frame = 0;
      if (!nav.getClientRects().length) return;
      const above = getComputedStyle(nav).getPropertyValue('--outline-above').trim() === '1';
      const offset = above ? Math.ceil(nav.getBoundingClientRect().height) + 10 : 16;
      if (offset !== previousOffset) {
        previousOffset = offset;
        scope.style.setProperty('--section-outline-offset', String(offset) + 'px');
      }
      const headings = ids.map(id => document.getElementById(id)).filter((el): el is HTMLElement => !!el?.getClientRects().length);
      if (!headings.length) return;
      const focused = headings.find(heading => heading === document.activeElement);
      const focusTop = focused?.getBoundingClientRect().top ?? Infinity;
      const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      let current = headings[0];
      // Two columns can start at the same height. Keep the reader's chosen section active.
      if (focused && (Math.abs(focusTop - offset) <= 4 || (atEnd && focusTop >= offset - 4 && focusTop < window.innerHeight))) {
        current = focused;
      } else if (atEnd) {
        current = headings[headings.length - 1];
      } else {
        let nearestTop = -Infinity;
        for (const heading of headings) {
          const top = heading.getBoundingClientRect().top;
          if (top > nearestTop && top <= offset + 4) {
            current = heading;
            nearestTop = top;
          }
        }
      }
      setActive(current.id);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    observer?.observe(nav);
    observer?.observe(scope);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
      scope.style.removeProperty('--section-outline-offset');
    };
  }, [ids]);

  function entryButton(entry: OutlineEntry) {
    return <li key={entry.id}>
      <button type="button" aria-controls={entry.id} aria-current={selected === entry.id ? 'location' : undefined}
        onClick={() => { setActive(entry.id); jumpToSection(entry.id); }}>{entry.label}</button>
      {entry.children && <ul aria-label={entry.label}>{entry.children.map(entryButton)}</ul>}
    </li>;
  }
  return <nav ref={navRef} className={'section-outline ' + (variant === 'rail' ? 'bim-outline' : 'workbench-outline')} aria-labelledby={titleId}>
    <div className="outline-bar-head">
      <h2 id={titleId}><Icon name="list" size={16}/>本页目录</h2>
      {variant === 'bar' && <button type="button" className="outline-fold" aria-expanded={!folded} aria-controls={listId}
        aria-label={folded ? '展开本页目录' : '收起本页目录'} onClick={() => setFolded(value => !value)}>
        {folded ? '展开' : '收起'}<Icon name="chevron" size={13}/>
      </button>}
    </div>
    <ul id={listId} hidden={folded}>{entries.map(entryButton)}</ul>
  </nav>;
}

/** A file picker, a saved result or a change of step can substantially change the same page's length. */
export function AutoPageOutline({ main }: { main: RefObject<HTMLElement | null> }) {
  const [entries, setEntries] = useState<OutlineEntry[]>([]);
  useEffect(() => {
    const root = main.current;
    if (!root) return;
    let frame = 0;
    let signature = '';
    const read = () => {
      frame = 0;
      const nav = root.querySelector<HTMLElement>(':scope > .workbench-outline');
      const used = nav ? nav.offsetHeight + (parseFloat(getComputedStyle(nav).marginBottom) || 0) : 0;
      const long = root.getBoundingClientRect().height - used > window.innerHeight * 1.75;
      const visible = long ? Array.from(root.querySelectorAll<HTMLElement>('[data-outline][id]'))
        .filter(el => el.getClientRects().length && !el.closest('[hidden]'))
        .map(el => ({ id: el.id, label: el.dataset.outline! })) : [];
      const next = visible.length >= 2 ? visible : [];
      const key = JSON.stringify(next);
      if (key !== signature) {
        signature = key;
        setEntries(next);
      }
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(read); };
    read();
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
    size?.observe(root);
    const content = new MutationObserver(changes => {
      if (changes.some(change => !(change.target instanceof Element && change.target.closest('.section-outline')))) schedule();
    });
    content.observe(root, {childList:true, subtree:true, attributes:true, attributeFilter:['open','hidden','data-outline']});
    window.addEventListener('resize', schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      content.disconnect();
      size?.disconnect();
    };
  }, [main]);
  return entries.length ? <SectionOutline entries={entries}/> : null;
}

