import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildingVerificationView } from '../features/BuildingVerificationView';
import scheduleArchive from '../fixtures/bastide/schedule-comparison.json';

const mode = vi.hoisted(() => ({ static: false, readOnly: false }));
vi.mock('../config', async original => ({
  ...await original<typeof import('../config')>(),
  get STATIC_SITE() { return mode.static; }, get READ_ONLY() { return mode.readOnly; },
}));
afterEach(() => { mode.static = false; mode.readOnly = false; });

const base = '/api/bim/live';
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const evidenceSha = 'c'.repeat(64);
const completed = (id: string, result: unknown) => response({ id, status: 'done', result, evidence_sha256: evidenceSha });
const source = (step: string, value: number) => ({ step, text: step + '=IFCPROPERTYSINGLEVALUE(…,' + value + ',…);' });
const report = {
  inputs: { old: { sha256: 'a'.repeat(64) }, new: { sha256: 'b'.repeat(64) } },
  board: { arch: 'riscv64', cpu_model: 'Spacemit(R) X60' }, elapsed_seconds: 59.813,
  started_at: '2026-11-29T02:00:00Z', finished_at: '2026-11-29T02:01:00Z',
  changes: [
    { element: 'W2', kind: 'window', dimension: 'width', before_mm: 1000, after_mm: 1250, before_source: source('#111', 1000), after_source: source('#222', 1250) },
    { element: 'D1', kind: 'door', dimension: 'height', before_mm: 3250, after_mm: 2950, before_source: source('#333', 3250), after_source: source('#444', 2950) },
  ],
};
const turnOn = () => screen.findByRole('button', { name: '在 K1 上核验' });

function serve(status: (id: string) => Promise<Response> | Response, cap = true) {
  const posts: FormData[] = [];
  const presets: string[] = [];
  const request = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === base + '/capabilities') return response({ enabled: cap, presets: {
      d1: { label: 'D1 门高', samples: { old: { revision: '685e6a1a' }, new: { revision: 'c43af463' } } },
      demo: { label: '门窗集中修订', samples: { old: { revision: '181dcc2d' }, new: { revision: 'ff44456a' } } },
    } });
    if (url.startsWith(base + '/runs?preset=') && init?.method === 'POST') {
      posts.push(init.body as FormData);
      presets.push(url.slice((base + '/runs?preset=').length));
      return response({ id: 'run-' + posts.length, status: 'queued' }, 202);
    }
    if (url.startsWith(base + '/runs/')) return status(url.slice((base + '/runs/').length));
    throw new Error('unexpected request: ' + url);
  });
  vi.stubGlobal('fetch', request);
  return { posts, request, presets };
}

describe('BIM desktop K1 live flow', () => {
  it('submits the default pair in one click and renders only this run, with its STEP text and evidence', async () => {
    const { posts, presets } = serve(id => completed(id, report));
    render(<BuildingVerificationView/>);
    const action = await turnOn();
    const outline = within(screen.getByRole('navigation', { name: '本页目录' }));
    fireEvent.click(outline.getByRole('button', { name: '现场核验' }));
    expect(document.getElementById('bim-live-title')).toHaveFocus();
    expect(screen.queryByRole('heading', { name: '本次核验结果' })).toBeNull();
    fireEvent.click(action);
    const result = within(await screen.findByRole('region', { name: '本次核验结果' }));
    expect(posts).toHaveLength(1);
    expect(presets).toEqual(['d1']);
    expect(posts[0].get('old')).toBeNull(); expect(posts[0].get('new')).toBeNull();
    const rows = within(result.getByRole('table', { name: '本次尺寸变化' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('D1 门 高度'); expect(rows[2]).toHaveTextContent('W2 窗 宽度');
    expect(within(rows[1]).getByText('3.25 米')).toBeVisible();
    expect(within(rows[1]).getByText('2.95 米')).toBeVisible();
    expect(within(rows[1]).getByText('降低 30 厘米')).toBeVisible();
    for (const value of ['run-1', 'Spacemit(R) X60', 'riscv64', '59.813 秒',
      '2026-11-29 10:00:00（北京时间 UTC+08:00）', '2026-11-29 10:01:00（北京时间 UTC+08:00）',
      report.inputs.old.sha256, report.inputs.new.sha256, evidenceSha]) expect(result.getByText(value)).toBeVisible();
    fireEvent.click(result.getByText('查看 D1 门 高度 的 IFC 原文'));
    expect(result.getByText('#333')).toBeVisible(); expect(result.getByText(source('#444', 2950).text)).toBeVisible();
    expect(result.getByRole('link', { name: '下载本次证据包' })).toHaveAttribute('href', base + '/runs/run-1/evidence');
    expect(screen.getByRole('heading', { name: /100 句盲测/ })).toBeVisible();
  });

  it('replaces either IFC independently, invalidates late results, and restores the selected example', async () => {
    let finish!: (r: Response) => void;
    const late = new Promise<Response>(resolve => { finish = resolve; });
    const { posts } = serve(id => id === 'run-1' ? late : completed(id, {
      ...report, changes: [{ ...report.changes[0], before_mm: 1500, after_mm: 1700 }],
    }));
    render(<BuildingVerificationView/>);
    fireEvent.click(await turnOn());
    await waitFor(() => expect(posts).toHaveLength(1));
    const newFile = new File(['new input'], 'new.ifc');
    const oldFile = new File(['old input'], 'old.ifc');
    fireEvent.change(screen.getByLabelText('替换新版 IFC'), { target: { files: [newFile] } });
    await act(async () => { finish(completed('run-1', report)); });
    expect(screen.queryByRole('heading', { name: '本次核验结果' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '核验这两版' }));
    const updated = within(await screen.findByRole('region', { name: '本次核验结果' }));
    expect(updated.getByText('加宽 20 厘米')).toBeVisible();
    expect(posts[1].get('old')).toBeNull(); expect((posts[1].get('new') as File).name).toBe('new.ifc');
    fireEvent.change(screen.getByLabelText('替换旧版 IFC'), { target: { files: [oldFile] } });
    expect(screen.queryByRole('link', { name: '下载本次证据包' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '恢复新版示例' }));
    fireEvent.click(screen.getByRole('button', { name: '核验这两版' }));
    await screen.findByRole('region', { name: '本次核验结果' });
    expect((posts[2].get('old') as File).name).toBe('old.ifc'); expect(posts[2].get('new')).toBeNull();
  });

  it('starts a fresh comparison when the other preset is chosen and does not reuse either prior input', async () => {
    const { posts, presets } = serve(id => completed(id, report));
    render(<BuildingVerificationView/>); await turnOn();
    fireEvent.change(screen.getByLabelText('替换旧版 IFC'), { target: { files: [new File(['a'], 'mine.ifc')] } });
    fireEvent.click(screen.getByRole('button', { name: '核验这两版' }));
    await screen.findByRole('region', { name: '本次核验结果' });
    fireEvent.change(screen.getByRole('combobox', { name: '选择示例版本' }), { target: { value: 'demo' } });
    expect(screen.queryByRole('region', { name: '本次核验结果' })).toBeNull();
    expect(screen.getByText('Bastide · 181dcc2d')).toBeVisible();
    expect(screen.getByText('Bastide · ff44456a')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '核验这两版' }));
    await screen.findByRole('region', { name: '本次核验结果' });
    expect(presets).toEqual(['d1', 'demo']);
    expect(posts[1].get('old')).toBeNull(); expect(posts[1].get('new')).toBeNull();
  });

  it('attaches the archived schedule only to the rows in the completed live run', async () => {
    const pair = scheduleArchive.pairs.find(p => p.old.revision.startsWith('685e6a1a'))!;
    serve(id => completed(id, { ...report, changes: [report.changes[1]],
      inputs: { old: { sha256: pair.old.ifcSha256 }, new: { sha256: pair.new.ifcSha256 } } }));
    render(<BuildingVerificationView/>); const action = await turnOn();
    expect(screen.queryByText('门窗表对照（归档）')).toBeNull();
    fireEvent.click(action);
    const current = within(await screen.findByRole('region', { name: '本次核验结果' }));
    expect(current.getByText('本次 1 项 · 两版相符 1 项 · 缺参考 0 项')).toBeVisible();
    fireEvent.click(current.getByText('门窗表对照（归档）'));
    expect(current.getByText('另有 11 项归档变化未在本次结果中匹配。')).toBeVisible();
  });

  it('resumes polling the same accepted job after a lost response', async () => {
    let n = 0;
    const { posts } = serve(id => ++n === 1 ? response({ detail: '连接暂时中断 203.0.113.18 token=sensitive' }, 503)
      : completed(id, { ...report, changes: [], summary: {
        comparable_dimensions: 0, unresolved_fields: 2, unpaired_old: 0, unpaired_new: 0,
      } }));
    render(<BuildingVerificationView/>);
    fireEvent.click(await turnOn());
    expect(await screen.findByRole('alert')).toHaveTextContent('连接暂时中断');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/203\.0\.113\.18|sensitive/);
    expect(screen.queryByRole('region', { name: '本次核验结果' })).toBeNull();
    expect(screen.getByRole('link', { name: '连接原 K1 工作台' })).toHaveAttribute('href', base + '/connection');
    fireEvent.click(screen.getByRole('button', { name: '重新读取本次状态' }));
    await screen.findByRole('region', { name: '本次核验结果' });
    expect(screen.getByText(/两版之间没有可比较的尺寸。另有 2 项/)).toBeVisible();
    expect(posts).toHaveLength(1);
  });

  it('requires the current evidence digest before displaying a completion', async () => {
    serve(id => response({ id, status: 'done', result: report }));
    render(<BuildingVerificationView/>); fireEvent.click(await turnOn());
    expect(await screen.findByRole('alert')).toHaveTextContent('返回记录不完整');
    expect(screen.queryByRole('link', { name: '下载本次证据包' })).toBeNull();
    expect(screen.queryByRole('region', { name: '本次核验结果' })).toBeNull();
    for (const name of ['K1 测速', '第二轮证据包', '首轮证据包', '逐题结果']) {
      expect(within(screen.getByRole('region', { name })).getByText(/归档/)).toBeVisible();
    }
  });

  it('rejects bad file types or oversized uploads before submitting', async () => {
    const { posts } = serve(() => response({}));
    render(<BuildingVerificationView/>); await turnOn();
    const input = screen.getByLabelText('替换旧版 IFC');
    fireEvent.change(input, { target: { files: [new File(['data'], 'text.txt')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('.ifc');
    const large = new File(['data'], 'big.ifc');
    Object.defineProperty(large, 'size', { value: 64 * 1024 * 1024 + 1 });
    fireEvent.change(input, { target: { files: [large] } });
    expect(screen.getByRole('alert')).toHaveTextContent('64 MiB');
    expect(screen.getByRole('button', { name: '在 K1 上核验' })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });

  it('keeps the archive usable on a disabled server and does not probe a static build', async () => {
    const { request } = serve(() => response({}), false);
    const first = render(<BuildingVerificationView/>);
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: '在 K1 上核验' })).toBeNull();
    expect(screen.getByRole('heading', { name: /100 句盲测/ })).toBeVisible();
    first.unmount(); request.mockClear(); mode.static = true;
    render(<BuildingVerificationView/>);
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: /首轮 20 句/ })).toBeVisible();
  });
});
