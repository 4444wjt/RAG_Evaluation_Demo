import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LiveBimResult, LiveChange } from '../api/bimLive';
import archive from '../fixtures/bastide/schedule-comparison.json';
import { BimScheduleComparison } from '../features/bim/BimScheduleComparison';

const label = (change: LiveChange) => change.element + ' ' + change.dimension;
const step = { step: '#1', text: '#1=…;' };
function recordedInput(oldRevision: string): LiveBimResult {
  const pair = archive.pairs.find(p => p.old.revision.startsWith(oldRevision))!;
  return { board: { arch: 'riscv64', cpu_model: 'test' }, started_at: '2026-11-29T00:00:00Z',
    finished_at: '2026-11-29T00:00:02Z', elapsed_seconds: 2,
    inputs: { old: { sha256: pair.old.ifcSha256 }, new: { sha256: pair.new.ifcSha256 } },
    changes: pair.changes.map(c => ({ element: c.element, kind: c.kind, dimension: c.dimension,
      before_mm: c.before, after_mm: c.after, before_source: step, after_source: step })),
  };
}

describe('live BIM rows compared with the archived opening schedules', () => {
  it.each([['181dcc2d', 32, 28, 4], ['685e6a1a', 12, 1, 11]] as const)(
    'counts checked and missing values for %s', (revision, total, matched, missing) => {
      render(<BimScheduleComparison result={recordedInput(revision)} label={label}/>);
      expect(screen.getByText('本次 ' + total + ' 项 · 两版相符 ' + matched + ' 项 · 缺参考 ' + missing + ' 项')).toBeVisible();
    });

  it('opens the exact old and new D1 and N4 rows at their version-specific line numbers', () => {
    render(<BimScheduleComparison result={recordedInput('181dcc2d')} label={label}/>);
    fireEvent.click(screen.getByText('门窗表对照（归档）'));
    const rows = within(screen.getByRole('table', { name: '本次模型与归档门窗表（毫米）' })).getAllByRole('row');
    const d1 = within(rows[1]), n4 = within(rows[2]);
    for (const [row, name, line] of [[d1, 'D1 clear_width', 2], [n4, 'N4 width', 6]] as const) {
      fireEvent.click(row.getByText('查看 ' + name + ' 的门窗表原行'));
      const old = row.getByRole('link', { name: '旧版门窗表第 ' + line + ' 行' });
      const newer = row.getByRole('link', { name: '新版门窗表第 ' + line + ' 行' });
      expect(old.getAttribute('href')).toContain('181dcc2d404902d55092852d7b89d770e9c9ebdc/');
      expect(newer.getAttribute('href')).toContain('ff44456a25565eb271db92cf8848229dd21cd313/');
      expect(old.getAttribute('href')).toMatch(new RegExp('#L' + line + '$'));
    }
    expect(d1.getByText(/^D1,arched_door,MS,1900,2950,.*830,/)).toBeVisible();
    expect(d1.getByText(/^D1,arched_door,MS,1900,3050,.*860,/)).toBeVisible();
    expect(n4.getByText(/^N4,window,MS,1200,1400,/)).toBeVisible();
    expect(n4.getByText(/^N4,window,MS,2050,1400,/)).toBeVisible();
  });

  it('checks each value and both complete ordered model fingerprints before showing a match', () => {
    const input = recordedInput('181dcc2d');
    const changed = { ...input, changes: [{ ...input.changes[0], before_mm: input.changes[0].before_mm + 1 }] };
    const page = render(<BimScheduleComparison result={changed} label={label}/>);
    expect(screen.getByText(/本次 1 项 · 两版相符 0 项 · 缺参考 0 项 · 未匹配归档 1 项/)).toBeVisible();
    const different = { old: input.inputs.old, new: { sha256: input.inputs.new.sha256.slice(0,63) + 'x' } };
    page.rerender(<BimScheduleComparison result={{ ...input, inputs: different }} label={label}/>);
    expect(screen.queryByText('门窗表对照（归档）')).toBeNull();
    page.rerender(<BimScheduleComparison result={{ ...input, inputs: { old: input.inputs.new, new: input.inputs.old } }} label={label}/>);
    expect(screen.queryByText('门窗表对照（归档）')).toBeNull();
  });
});
