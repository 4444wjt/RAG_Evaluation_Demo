import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { KnowledgeAgent } from '../features/KnowledgeAgent';
import { KnowledgeUpdateView } from '../features/KnowledgeUpdateView';

const visibility = vi.hoisted(() => ({ readOnly: false, staticSite: false, byok: false }));
vi.mock('../config', async (original) => ({ ...await original<typeof import('../config')>(),
  get READ_ONLY() { return visibility.readOnly; }, get STATIC_SITE() { return visibility.staticSite; }, get BYOK() { return visibility.byok; } }));
beforeEach(() => { visibility.readOnly = false; visibility.staticSite = false; visibility.byok = false; });

it('requires separate proposal, approval, apply, recheck and rollback actions', async () => {
  const candidate = (status: string, state = 'idle', draft = 'old', recheck = null) => ({ id: 'a'.repeat(32), draft,
    draft_sha256: 'b'.repeat(64), model_call: { response_raw: '{"candidate_index":0}' }, recheck,
    changeset: { task_status: 'completed', transaction_state: state, agent_errors: [],
      entries: [{ id: 'entry-0001', status, diff: '-old\n+new', checker_errors: [] }] } });
  const fetcher = vi.spyOn(globalThis, 'fetch');
  const reply = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
  const report = { items: [{ new_checks: [{ status: 'MATCHED' }] }] };
  const history = [{ draft_sha256: 'c'.repeat(64), report }];
  fetcher.mockResolvedValueOnce(reply(candidate('proposed'))).mockResolvedValueOnce(reply(candidate('approved')))
    .mockResolvedValueOnce(reply(candidate('applied', 'applied', 'new')))
    .mockResolvedValueOnce(reply({ ...candidate('applied', 'applied', 'new'), recheck: report, recheck_draft_sha256: 'c'.repeat(64), recheck_history: history }))
    .mockResolvedValueOnce(reply({ ...candidate('rolled_back', 'rolled_back'), recheck_history: history }));
  render(<KnowledgeAgent input={{ task: '{}', files: {} }}/>);
  expect(screen.getByRole('button', { name: '应用到候选副本' })).toBeDisabled();
  for (const name of ['本机模型提出候选', '批准此候选', '应用到候选副本', '复查候选', '撤销候选']) {
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(screen.getByRole('button', { name: '本机模型提出候选' })).toBeEnabled());
    if (name === '复查候选') expect(screen.getByText(/^当前草稿复查：MATCHED/)).toBeInTheDocument();
  }
  expect(fetcher).toHaveBeenCalledTimes(5);
  expect(fetcher.mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual(['agent-candidates', 'approve', 'apply', 'recheck', 'rollback']);
  expect(screen.queryByText(/^当前草稿复查/)).not.toBeInTheDocument();
  expect(screen.getByText('历史复查（对应当时草稿）')).toBeInTheDocument();
  expect(screen.getByText(`第 1 次 · MATCHED · 草稿 SHA-256 ${'c'.repeat(64)}`)).toBeInTheDocument();
});

it('exposes the local candidate after the normal scan and hides it in all public modes', async () => {
  window.history.replaceState({}, '', '#/lab/knowledge-update');
  const source = { source_id: 'local-note', title: '本地来源', url: 'https://example.test/note',
    extraction: { fetch_backend: 'html_requests', include_filters: [] }, collector_ready: false };
  const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    if (String(url).endsWith('/sources')) return reply({ sources: [source] });
    return reply({ report: { schema_version: 'knowledge-update-report/v2', mode: 'scan', run_status: 'COMPLETED',
      bindings: {}, summary: { declared_item_count: 1, result_item_count: 1, input_error_count: 0 }, sources: [], items: [], input_errors: [] },
      handover: '', run: { schema_version: 'knowledge-update-run/v2', http_status: 200 } });
  });
  const page = render(<KnowledgeUpdateView/>);
  fireEvent.click(await screen.findByRole('checkbox', { name: /本地来源/ }));
  for (const side of ['改动前', '改动后']) {
    fireEvent.change(screen.getByLabelText(`本地来源 · ${side}快照`), { target: { value: 'manual' } });
    fireEvent.change(screen.getByLabelText(`本地来源 · ${side}文本`), { target: { value: side === '改动前' ? '金额100' : '金额200' } });
  }
  fireEvent.click(screen.getByRole('button', { name: '输入条目' }));
  fireEvent.change(screen.getByLabelText('原稿'), { target: { value: '金额100' } });
  fireEvent.click(within(screen.getByRole('group', { name: '关联来源' })).getByRole('checkbox', { name: '本地来源' }));
  fireEvent.click(screen.getByRole('button', { name: '扫描 scan' }));
  expect(await screen.findByRole('heading', { name: '本机模型有限修订' })).toBeInTheDocument();
  for (const mode of ['readOnly', 'staticSite', 'byok'] as const) {
    visibility[mode] = true; page.rerender(<KnowledgeUpdateView/>);
    expect(screen.queryByRole('button', { name: '本机模型提出候选' })).not.toBeInTheDocument();
    visibility[mode] = false; page.rerender(<KnowledgeUpdateView/>);
  }
});

it('reads back a checker rejection after a failed apply and disables old actions', async () => {
  const candidate = (status: string) => ({ id: 'a'.repeat(32), draft: 'old', draft_sha256: 'b'.repeat(64),
    model_call: null, recheck: null, changeset: { task_status: 'completed', transaction_state: 'idle', agent_errors: [],
      entries: [{ id: 'entry-0001', status, diff: '-old\n+new', checker_errors: [] }] } });
  const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 422, json: async () => body }) as Response;
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(candidate('proposed')))
    .mockResolvedValueOnce(reply(candidate('approved')))
    .mockResolvedValueOnce(reply({ detail: 'before_sha256 mismatch' }, false))
    .mockResolvedValueOnce(reply(candidate('checker_rejected')));
  render(<KnowledgeAgent input={{ task: '{}', files: {} }}/>);
  for (const name of ['本机模型提出候选', '批准此候选', '应用到候选副本']) {
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(screen.getByRole('button', { name: '本机模型提出候选' })).toBeEnabled());
  }
  expect(screen.getByRole('alert')).toHaveTextContent('before_sha256 mismatch');
  expect(screen.getByRole('button', { name: '批准此候选' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '应用到候选副本' })).toBeDisabled();
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(fetcher.mock.calls[3][0]).toBe(`/api/knowledge-update/agent-candidates/${'a'.repeat(32)}`);
});
