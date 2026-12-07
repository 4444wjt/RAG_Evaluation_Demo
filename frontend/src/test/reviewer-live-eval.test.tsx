import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReviewerLiveEval } from '../features/ReviewerLiveEval';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const id = 'a'.repeat(32);
const token = 'b'.repeat(64);
const key = 'dummy-model-key-never-sent-out';
const complete = (record_id: string | null, models: Record<string, { question: string }[]> = { 'deepseek-chat': [{ question: '本次问题文本' }] }) => ({
  record_id, gate_passed:false, gate_message:'本次未达门禁阈值', model_dfs:models,
  summary:[], summary_df:[], chart_path:null, html_path:null, total_elapsed_seconds:1,
});

function submit() {
  fireEvent.change(screen.getByLabelText('评委访问码'), { target: { value: token } });
  fireEvent.change(screen.getByLabelText('你的模型 API Key'), { target: { value: key } });
  fireEvent.submit(screen.getByRole('button', { name: '开始实跑' }).closest('form')!);
}
function reply(value: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(value), { status }));
}

it('runs the sample and shows the real returned gate separately; the provider key is sent only to evaluate', async () => {
  const download = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(download);
  const makeObjectUrl = vi.fn().mockReturnValue('blob:report');
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: makeObjectUrl, revokeObjectURL: vi.fn() }));
  const http = vi.fn((url: string, init: RequestInit) => {
    expect(new URL(url).origin).toBe('https://byok.dev2027.us.ci');
    expect(init.credentials).toBe('omit');
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>)['X-VeriScope-Session']).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(init.headers)).not.toContain(key);
    if (url.includes('/inputs?')) return reply({ relative_path: 'sample' });
    if (url.endsWith('/evaluate')) {
      expect(JSON.parse(String(init.body)).byok_models[0]).toMatchObject({ api_key: key, base_url: 'https://api.deepseek.com' });
      return reply({ job_id: id }, 202);
    }
    expect(String(init.body)).not.toContain(key);
    if (url.includes('/jobs/')) return reply({ status: 'completed', result: complete(id) });
    if (url.endsWith('/download')) return reply({ result: {} });
    throw new Error('unexpected endpoint');
  });
  vi.stubGlobal('fetch', http);
  render(<ReviewerLiveEval/>);
  submit();
  expect(await screen.findByText('质量门禁：FAIL')).toBeInTheDocument();
  expect(screen.getByLabelText('你的模型 API Key')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: '下载本次报告（JSON）' }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(http).toHaveBeenCalledTimes(5);
  vi.restoreAllMocks();
});

it('does not submit a model job when access is rejected', async () => {
  const http = vi.fn(() => reply({ detail: key }, 403));
  vi.stubGlobal('fetch', http);
  render(<ReviewerLiveEval/>);
  submit();
  const note = await screen.findByRole('alert');
  expect(note).toHaveTextContent('评委访问码无效');
  expect(note).not.toHaveTextContent(key);
  expect(http).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: /下载/ })).not.toBeInTheDocument();
});

it('runs two models with an explicit independent judge and keeps trace on the same panel', async () => {
  const model = 'qwen-flash';
  const judge = 'judge-model';
  const http = vi.fn((url: string, init: RequestInit) => {
    if (url.includes('/inputs?')) return reply({relative_path:'sample'});
    if (url.endsWith('/evaluate')) {
      const payload = JSON.parse(String(init.body));
      expect(payload.model_names).toEqual(['deepseek-chat',model]);
      expect(payload.judge_model_name).toBe(judge);
      expect(payload.byok_models).toHaveLength(3);
      return reply({job_id:id},202);
    }
    expect(String(init.body)).not.toContain(key);
    return reply({ status:'completed', result:complete(id, {'deepseek-chat':[{question:'本次问题文本'}], [model]:[{question:'第二个问题'}]}) });
  });
  vi.stubGlobal('fetch',http);
  render(<ReviewerLiveEval/>);
  fireEvent.click(screen.getByRole('button',{name:'添加模型'}));
  fireEvent.click(screen.getByRole('button',{name:'添加模型'}));
  fireEvent.change(screen.getByLabelText('模型 ID 2'),{target:{value:model}});
  fireEvent.change(screen.getByLabelText('模型 ID 3'),{target:{value:judge}});
  fireEvent.change(screen.getByLabelText('模型用途 3'),{target:{value:'judge'}});
  fireEvent.change(screen.getByLabelText('你的模型 API Key 2'),{target:{value:key+'-2'}});
  fireEvent.change(screen.getByLabelText('你的模型 API Key 3'),{target:{value:key+'-3'}});
  submit();
  expect(await screen.findByText('独立裁判：judge-model')).toBeInTheDocument();
  expect(screen.getByLabelText('你的模型 API Key 3')).toHaveValue('');
  fireEvent.click(screen.getByRole('button',{name:'逐题证据溯源'}));
  expect(await screen.findByRole('heading',{name:'逐句溯源'})).toBeInTheDocument();
  expect(screen.getAllByText('本次问题文本').length).toBeGreaterThan(0);
});

it('keeps actual metrics when record saving fails rather than asking to repeat paid calls', async () => {
  const http = vi.fn((url: string) => {
    if (url.includes('/inputs?')) return reply({relative_path:'sample'});
    if (url.endsWith('/evaluate')) return reply({job_id:id},202);
    return reply({status:'completed',result:complete(null)});
  });
  vi.stubGlobal('fetch',http);
  render(<ReviewerLiveEval/>);
  submit();
  expect(await screen.findByText('评测已完成，服务端未保存记录。请下载本页备份，无需重跑。')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'下载本页备份（JSON）'})).toBeEnabled();
  expect(http).toHaveBeenCalledTimes(4);
});
