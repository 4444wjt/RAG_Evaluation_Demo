import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BYOK_PROVIDERS, MAX_BYOK_MODELS, validateByokModel } from '../api/byok';
import type { ByokModel } from '../api/byok';
import { isEvaluationResult } from '../api/client';
import type { EvaluationResult } from '../api/types';
import { ComparisonView } from './ComparisonView';
import { TraceView } from './TraceView';
import { K1RecognitionPanel } from './K1RecognitionPanel';
import './gate-audit.css';
import './models.css';

const API = 'https://byok.dev2027.us.ci/api';
const ID = /^[0-9a-f]{32}$/;
const CODE = /^[0-9a-f]{64}$/;
const SAMPLE_CASE = { question: '北区观测站哪一年开放？', ground_truth: '2021 年', case_type: 'positive' };
type Job = { status: string; result?: unknown };
type ModelDraft = { id: number; provider: number; name: string; role: 'candidate' | 'judge' };
type ViewResult = { evaluated: string[]; judge?: string; data: EvaluationResult; record: string | null };

function secureId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
}

function problem(status: number) {
  if (status === 403) return '评委访问码无效，请向作品团队获取有效访问码。';
  if (status === 413 || status === 415) return '文件太大或格式不受支持。';
  if (status === 422) return '请检查模型 ID 或题集格式，或先用内置单题试跑。';
  if (status === 429 || status === 503) return '服务正忙，请稍后重试。';
  return '请求没有完成（HTTP ' + status + '），未生成本次结果。';
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    function stop() { window.clearTimeout(timer); reject(signal.reason); }
    const timer = window.setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}

export function ReviewerLiveEval() {
  const [models, setModels] = useState<ModelDraft[]>([{ id: 1, provider: 0, name: BYOK_PROVIDERS[0].name, role: 'candidate' }]);
  const [detail, setDetail] = useState<'metrics' | 'trace'>('metrics');
  const modelNumber = useRef(1);
  const [custom, setCustom] = useState(false);
  const [recognized, setRecognized] = useState<File>();
  const [recognizing, setRecognizing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ViewResult>();
  const invite = useRef<HTMLInputElement>(null);
  const keyFields = useRef(new Map<number, HTMLInputElement>());
  const changeModel = (id: number, change: Partial<ModelDraft>) => setModels(activeModels =>
    activeModels.map(row => row.id === id ? { ...row, ...change } : row));
  const document = useRef<HTMLInputElement>(null);
  const testset = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const owner = useRef<{ session: string; access: string } | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const request = async (path: string, signal: AbortSignal, body?: BodyInit, contentType?: string) => {
    if (!owner.current) throw new Error('请重新填写访问码。');
    const response = await fetch(API + path, { method: body === undefined ? 'GET' : 'POST', body, signal,
      credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'X-VeriScope-Reviewer': owner.current.access, 'X-VeriScope-Session': owner.current.session,
        ...(contentType ? { 'Content-Type': contentType } : {}) } });
    if (!response.ok) throw new Error(problem(response.status));
    return response;
  };

  const run = async (event: FormEvent) => {
    event.preventDefault();
    if (active.current || recognizing) return;
    setError('');
    setResult(undefined);
    const access = invite.current?.value.trim() ?? '';
    if (!CODE.test(access)) { setError('请输入组织方提供的 64 位评委访问码。'); return; }
    const evaluated = models.filter(row => row.role === 'candidate').map(row => row.name.trim());
    const judges = models.filter(row => row.role === 'judge');
    if (!evaluated.length || judges.length > 1 || models.length > MAX_BYOK_MODELS) {
      setError('至少选择一个参评模型，最多添加一个独立裁判。'); return;
    }
    const byok_models: ByokModel[] = [];
    for (const row of models) {
      const candidate = { name: row.name.trim(), base_url: BYOK_PROVIDERS[row.provider].base_url,
        api_key: keyFields.current.get(row.id)?.value.trim() ?? '' };
      const invalid = validateByokModel(candidate, byok_models.map(entry => entry.name));
      if (invalid) { setError(invalid); return; }
      byok_models.push(candidate);
    }
    const judge = judges[0]?.name.trim();
    const doc = custom ? document.current?.files?.[0] ?? recognized :
      new File(['北区观测站于 2021 年正式开放，由河川观测组运营。'], 'sample.txt');
    const cases = custom ? testset.current?.files?.[0] :
      new File([JSON.stringify([SAMPLE_CASE])], 'sample.json');
    if (!doc || !cases) { setError('请选择原文和题集，或改用内置单题。'); return; }

    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    if (!owner.current || owner.current.access !== access) owner.current = { access, session: secureId() };
    const timeLimit = window.setTimeout(() => controller.abort(), 600_000);
    setBusy(true);
    setMessage('正在上传原文和题集…');
    try {
      const upload = async (kind: string, file: File) => {
        const query = new URLSearchParams({ kind, filename: file.name });
        const value = await (await request('/inputs?' + query, signal, file, 'application/octet-stream')).json();
        if (typeof value.relative_path !== 'string') throw new Error('服务器没有返回有效的上传回执。');
        return value.relative_path as string;
      };
      const doc_path = await upload('document', doc);
      const testset_path = await upload('testset', cases);
      const pending = request('/evaluate', signal, JSON.stringify({ doc_path, testset_path, model_names: evaluated,
        ...(judge ? { judge_model_name: judge } : {}), byok_models }), 'application/json');
      byok_models.length = 0;
      for (const field of keyFields.current.values()) field.value = '';
      const queued = await (await pending).json();
      if (!ID.test(queued.job_id ?? '')) throw new Error('服务器没有返回有效的任务编号。');
      setMessage('模型已开始评测，等待服务端返回…');
      while (true) {
        const job: Job = await (await request('/jobs/' + queued.job_id, signal)).json();
        if (job.status === 'completed') {
          if (!isEvaluationResult(job.result)) throw new Error('任务已结束，但未收到完整的评测回执。');
          const record = typeof job.result.record_id === 'string' && ID.test(job.result.record_id) ? job.result.record_id : null;
          setDetail('metrics');
          setResult({ record, evaluated, judge, data: job.result });
          setMessage(record ? '本次实跑已完成。' : '评测已完成，服务端未保存记录。请下载本页备份，无需重跑。');
          break;
        }
        if (job.status !== 'running' && job.status !== 'queued') throw new Error('模型评测未完成，请检查账号额度、模型权限或模型服务状态。');
        await delay(2000, signal);
      }
    } catch (err) {
      setMessage('');
      if (signal.aborted) setError('等待超时，当前页面没有收到评测结果。');
      else if (err instanceof TypeError) setError('测评接口暂不可达，请稍后重试。');
      else setError(err instanceof Error && /^[\u3000-\u9fff]/u.test(err.message) ? err.message : '未能读取评测结果。');
    } finally {
      byok_models.length = 0;
      window.clearTimeout(timeLimit);
      active.current = null;
      setBusy(false);
    }
  };

  const download = async () => {
    if (!result || active.current) return;
    active.current = new AbortController();
    const controller = active.current;
    const timer = window.setTimeout(() => controller.abort(), 30_000);
    setBusy(true);
    setError('');
    try {
      const data = result.record
        ? await (await request('/evaluations/' + result.record + '/download', controller.signal)).blob()
        : new Blob([JSON.stringify({ source: 'live', evaluated_models: result.evaluated, judge_model: result.judge ?? null,
          result: result.data }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(data);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = '本次模型评测-' + (result.record?.slice(0, 8) ?? '未保存备份') + '.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('下载未完成，请保持当前页面打开后重试。'); }
    finally { window.clearTimeout(timer); active.current = null; setBusy(false); }
  };

  return <section className="audit-panel mc-view" aria-labelledby="reviewer-live-title">
    <div className="audit-panel-head"><div>
      <h2 id="reviewer-live-title" tabIndex={-1}>自带 API Key 实时评测</h2>
      <p>用自己的账号跑一题，或上传原文和题集。可对比多个模型，也可指定独立裁判。实跑结果留在这里，下方仍是历史快照。</p>
    </div></div>
    <form className="mc-form" onSubmit={run} autoComplete="off">
      <fieldset disabled={busy || recognizing}>
        {models.map((row, index) => {
          const suffix = index === 0 ? '' : ' ' + (index + 1);
          const provider = 'reviewer-provider-' + row.id;
          const model = 'reviewer-model-' + row.id;
          const key = 'reviewer-api-key-' + row.id;
          return <div className="mc-field" key={row.id}>
            <label htmlFor={provider}>模型服务商{suffix}</label><select id={provider} value={row.provider} onChange={event => {
              const chosen = Number(event.target.value);
              const keyInput = keyFields.current.get(row.id);
              if (keyInput) keyInput.value = '';
              changeModel(row.id, { provider: chosen, name: BYOK_PROVIDERS[chosen].name });
            }}>{BYOK_PROVIDERS.map((item, i) => <option key={item.label} value={i}>{item.label}</option>)}</select>
            <label htmlFor={model}>模型 ID{suffix}</label><input id={model} required maxLength={128} value={row.name} onChange={event => changeModel(row.id, { name: event.target.value })}/>
            <label htmlFor={key}>你的模型 API Key{suffix}</label><input id={key} autoComplete="off" required maxLength={4096} type="password" ref={node => {
              if (node) keyFields.current.set(row.id, node); else keyFields.current.delete(row.id);
            }}/>
            {models.length > 1 && <><label>模型用途{suffix}<select value={row.role} onChange={e => changeModel(row.id, { role: e.target.value === 'judge' ? 'judge' : 'candidate' })}>
              <option value="candidate">参评模型</option><option value="judge">独立裁判</option>
            </select></label><button className="btn btn-ghost" type="button" onClick={() => setModels(previous => {
              const remaining = previous.filter(entry => entry.id !== row.id);
              return remaining.length === 1 ? [{ ...remaining[0], role: 'candidate' }] : remaining;
            })}>移除模型{suffix}</button></>}
          </div>;
        })}
        <div className="mc-form-actions"><button type="button" className="btn btn-secondary" disabled={models.length >= MAX_BYOK_MODELS}
          onClick={() => { const id = ++modelNumber.current; setModels(previous => [...previous, { id, provider: 1, name: '', role: 'candidate' }]); }}>添加模型</button></div>
        <div className="mc-field"><label htmlFor="reviewer-access">评委访问码</label><input id="reviewer-access" autoComplete="off" required maxLength={64} type="password" ref={invite}/><small>最多三个模型（含裁判）。网页不保存 API Key，调用额度由你填写的账号承担。</small></div>
        <div className="mc-field"><label htmlFor="reviewer-input">评测材料</label><select id="reviewer-input" value={custom ? 'files' : 'sample'} onChange={event => setCustom(event.target.value === 'files')}>
          <option value="sample">内置示例 · 1 题</option><option value="files">上传自己的材料</option>
        </select></div>
        {custom && <>
          <div className="mc-field"><label htmlFor="reviewer-document">原文（TXT / Markdown）</label><input id="reviewer-document" required={!recognized} type="file" accept=".txt,.md" ref={document}/>{recognized && <small>已选原 K1 识别文字；可另行覆盖。</small>}</div>
          <div className="mc-field"><label htmlFor="reviewer-cases">题集（JSON / CSV / TXT）</label><input id="reviewer-cases" required type="file" accept=".json,.csv,.txt" ref={testset}/></div>
        </>}
        <div className="mc-form-actions"><button className="btn btn-primary" type="submit">{busy ? '处理中…' : '开始实跑'}</button></div>
      </fieldset>
    </form>
    <p role="status" aria-live="polite">{message}</p>
    {error && <p className="mc-error" role="alert">{error}</p>}
    {import.meta.env.VITE_K1_MATERIALS === '1' && <K1RecognitionPanel disabled={busy} onBusy={setRecognizing} getAccess={() => invite.current?.value ?? ''}
      onUseText={file => { if (document.current) document.current.value = ''; setRecognized(file); setCustom(true); }}/>}
    {result && <section className="mc-live-result" aria-label="本次实跑结果">
      <h3>本次实跑结果</h3>
      {result.judge && <p>独立裁判：{result.judge}</p>}
      <ul>{result.evaluated.map(name => <li key={name}>{name} · {Object.hasOwn(result.data.model_dfs, name) ? result.data.model_dfs[name].length + ' 条结果' : '未返回逐题结果'}</li>)}</ul>
      <p>质量门禁：{result.data.gate_passed ? 'PASS' : 'FAIL'}</p>
      <p>{result.data.gate_message}</p>
      <div className="mc-form-actions" role="group" aria-label="本次实跑视图">
        <button className="btn btn-secondary" type="button" aria-pressed={detail === 'metrics'} onClick={() => setDetail('metrics')}>多模型指标对比</button>
        <button className="btn btn-secondary" type="button" aria-pressed={detail === 'trace'} onClick={() => setDetail('trace')}>逐题证据溯源</button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void download()}>{result.record ? '下载本次报告（JSON）' : '下载本页备份（JSON）'}</button>
      </div>
      {detail === 'metrics' ? <ComparisonView result={result.data}/> : <TraceView result={result.data}/>}
    </section>}
  </section>;
}
