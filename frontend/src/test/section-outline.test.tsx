import { useRef } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AutoPageOutline } from '../components/SectionOutline';

function Results({ loaded, showSources = false }: { loaded: boolean; showSources?: boolean }) {
  const main = useRef<HTMLElement>(null);
  return <main ref={main} data-long={loaded}>
    <AutoPageOutline main={main}/>
    <h2 id="summary" data-outline="结论">核验结论</h2>
    {loaded && <h2 id="scores" data-outline="逐题得分">逐题得分</h2>}
    <section hidden={!showSources}><h2 id="sources" data-outline="来源">来源</h2></section>
  </main>;
}

afterEach(() => vi.restoreAllMocks());

it('follows the sections visible in a loaded result and removes the outline when the page becomes short', async () => {
  // jsdom has no layout. Give the fixture the two heights and visible boxes a browser would measure.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, 500, this.dataset.long === 'true' ? window.innerHeight * 3 : 64);
  });
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue({ length: 1 } as DOMRectList);
  const { rerender } = render(<Results loaded={false}/>);
  const name = { name: '本页目录' };
  expect(screen.queryByRole('navigation', name)).toBeNull();
  rerender(<Results loaded/>);
  const nav = within(await screen.findByRole('navigation', name));
  expect(nav.queryByRole('button', { name: '来源' })).toBeNull();
  const originalHash = window.location.hash;
  fireEvent.click(nav.getByRole('button', { name: '逐题得分' }));
  expect(screen.getByRole('heading', { name: '逐题得分' })).toHaveFocus();
  expect(window.location.hash).toBe(originalHash);
  rerender(<Results loaded showSources/>);
  expect(await nav.findByRole('button', { name: '来源' })).toHaveAttribute('aria-controls', 'sources');
  fireEvent.click(nav.getByRole('button', { name: '收起本页目录' }));
  expect(nav.queryByRole('list')).toBeNull();
  fireEvent.click(nav.getByRole('button', { name: '展开本页目录' }));
  expect(nav.getByRole('list')).toBeVisible();
  rerender(<Results loaded={false}/>);
  await waitFor(() => expect(screen.queryByRole('navigation', name)).toBeNull());
});
