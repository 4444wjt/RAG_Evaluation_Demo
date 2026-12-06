import { useRef } from 'react';
import { Icon } from '../../components/Icon';
import { bimEvidenceUrl } from '../../api/bimLive';
import type { BimExample, BimPreset, LiveBimResult, LiveChange, ModelSide } from '../../api/bimLive';
import { inputError, type BimLive } from './useBimLive';
import { BimScheduleComparison } from './BimScheduleComparison';
import { BimRunArchive } from './BimRunArchive';
import './bim-live.css';

const sides = ['old', 'new'] as const;
const sideNames = { old: '旧版', new: '新版' };
const bastide = {
  old: { label: 'Bastide', revision: '685e6a1a' },
  new: { label: 'Bastide', revision: 'c43af463' },
};
const dimensions: Record<string, string> = {
  height: '高度', width: '宽度', clear_height: '净高', clear_width: '净宽',
  opening_height: '洞口高', opening_width: '洞口宽', leaf_height: '扇高', leaf_width: '扇宽',
};
const kinds: Record<string, string> = { door: '门', window: '窗', opening: '洞口' };
const numberFormat = new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 9 });
const format = (n: number) => numberFormat.format(n);
const metres = (mm: number) => format(mm / 1000) + ' 米';
const changeName = (c: LiveChange) => [c.element, kinds[c.kind] ?? c.kind, dimensions[c.dimension] ?? c.dimension].join(' ');
const beijing = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function RunTime({ value }: { value: string }) {
  return <time dateTime={value}>{beijing.format(new Date(value))}（北京时间 UTC+08:00）</time>;
}

function difference(c: LiveChange) {
  const diff = c.after_mm - c.before_mm;
  if (diff === 0) return '尺寸相同';
  const verb = c.dimension.includes('height') ? (diff > 0 ? '升高' : '降低')
    : c.dimension.includes('width') ? (diff > 0 ? '加宽' : '变窄') : (diff > 0 ? '增加' : '减少');
  return verb + ' ' + format(Math.abs(diff) / 10) + ' 厘米';
}

function ModelInput({ side, example, file, replace }: {
  side: ModelSide; example: BimExample; file: File | null; replace: (side: ModelSide, file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const label = sideNames[side];
  const error = inputError(file);
  const selected = file ? file.name : example.label + (example.revision ? ' · ' + example.revision.slice(0, 8) : '');
  return <div className="bim-live-input">
    <div className="bim-live-input-head"><strong>{label} IFC</strong>{file && <button type="button" className="bim-live-reset" onClick={() => {
      if (input.current) input.current.value = '';
      replace(side, null);
    }}>{'恢复' + label + '示例'}</button>}</div>
    <span className="bim-live-filename" id={'bim-live-name-' + side}>{selected}</span>
    <input type="file" ref={input} accept=".ifc" aria-label={'替换' + label + ' IFC'}
      aria-invalid={!!error} aria-describedby={'bim-live-name-' + side + (error ? ' bim-live-error-' + side : '')}
      onChange={e => { const next = e.currentTarget.files?.[0]; if (next) replace(side, next); }}/>
    {error && <span id={'bim-live-error-' + side} className="bim-live-input-error" role="alert">{error}</span>}
  </div>;
}

function OriginalLines({ change }: { change: LiveChange }) {
  return <details className="bim-live-lines">
    <summary>{'查看 ' + changeName(change) + ' 的 IFC 原文'}</summary>
    {sides.map(side => {
      const source = side === 'old' ? change.before_source : change.after_source;
      return <div key={side}><div><strong>{sideNames[side]}</strong> <code>{source.step}</code></div>
        <pre tabIndex={0} aria-label={sideNames[side] + ' IFC 原文'}><code>{source.text}</code></pre></div>;
    })}
  </details>;
}

function LiveResult({ id, result, evidenceSha }: { id: string; result: LiveBimResult; evidenceSha: string }) {
  // Feature the door case when the current run actually found that change.
  const door = result.changes.filter(change => change.kind === 'door' && change.element.trim().toUpperCase() === 'D1');
  const doorExample = door.find(change => change.dimension === 'clear_width') ?? door.find(change => change.dimension === 'height');
  const windowExample = result.changes.find(change => change.kind === 'window' && change.element === 'N4' && change.dimension === 'width');
  const featured = [doorExample,windowExample].filter((change): change is LiveChange => change !== undefined);
  const ordered = [...featured,...result.changes.filter(change=>!featured.includes(change))];
  const stats = result.summary;
  const pending = stats?.unresolved_fields ?? (Array.isArray(result.unresolved) ? result.unresolved.length : undefined);
  return <section className="bim-live-result" aria-labelledby="bim-live-result-title">
    <header className="bim-live-result-head"><div>
      <h3 id="bim-live-result-title">本次核验结果</h3>
      <p>{ordered.length ? '确认 ' + ordered.length + ' 项尺寸变化。'
        : stats?.comparable_dimensions === 0 ? '两版之间没有可比较的尺寸。' : '本次未核实到尺寸变化。'}
        {typeof pending === 'number' && pending > 0 && '另有 ' + pending + ' 项尺寸需人工复核。'}
        {stats && (stats.unpaired_old > 0 || stats.unpaired_new > 0) &&
          '未能配对的构件有旧版 ' + stats.unpaired_old + ' 个、新版 ' + stats.unpaired_new + ' 个。'}</p>
    </div><a className="btn btn-secondary" href={bimEvidenceUrl(id)} download="evidence.zip"><Icon name="file" size={16}/>下载本次证据包</a></header>
    {featured.map(change => <p className="bim-live-highlight" key={changeName(change)}><strong>{changeName(change)}</strong>
      <span>{metres(change.before_mm)} → {metres(change.after_mm)}</span><b>{difference(change)}</b>
      <small>{format(change.before_mm)} → {format(change.after_mm)} mm</small></p>)}
    <dl className="bim-live-run-info">
      <div><dt>运行编号</dt><dd><code>{id}</code></dd></div>
      <div><dt>板端耗时</dt><dd>{format(result.elapsed_seconds)} 秒</dd></div>
      <div><dt>板上架构（uname -m）</dt><dd><code>{result.board.arch}</code></dd></div>
      <div><dt>CPU 型号</dt><dd>{result.board.cpu_model}</dd></div>
      <div><dt>开始时间</dt><dd><RunTime value={result.started_at}/></dd></div>
      <div><dt>完成时间</dt><dd><RunTime value={result.finished_at}/></dd></div>
      {sides.map(side => <div className="bim-live-hash" key={side}><dt>{sideNames[side]} IFC 的 SHA-256</dt><dd><code>{result.inputs[side].sha256}</code></dd></div>)}
      <div className="bim-live-hash"><dt>证据包 SHA-256</dt><dd><code>{evidenceSha}</code></dd></div>
    </dl>
    <BimRunArchive key={id} id={id} sha={evidenceSha}/>
    {ordered.length > 0 && <div className="bim-table-scroll">
      <table className="bim-grid-table bim-live-table"><caption>本次尺寸变化</caption>
        <thead><tr><th scope="col">构件 / 尺寸</th><th scope="col">旧版</th><th scope="col">新版</th><th scope="col">变化</th></tr></thead>
        <tbody>{ordered.map((c, index) => <tr key={index}>
          <th scope="row"><strong>{changeName(c)}</strong><OriginalLines change={c}/></th>
          <td>{metres(c.before_mm)}</td><td>{metres(c.after_mm)}</td><td className="bim-live-delta">{difference(c)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <BimScheduleComparison result={result} label={changeName}/>
  </section>;
}

const activity = { submitting: '正在提交本次模型…', queued: '任务已提交，正在等待 K1。', running: 'K1 正在核对两版模型…' };

export function BimLiveVerification({ live }: { live: BimLive }) {
  const { capability, state, files, preset, replace } = live;
  const running = state.phase === 'queued' || state.phase === 'running' || state.phase === 'submitting';
  return <section className="bim-live-panel" aria-labelledby="bim-live-title">
    <header className="bim-live-heading"><div>
      <h2 id="bim-live-title" tabIndex={-1}>现场核验</h2>
      <p>使用 Bastide 的一对真实版本，也可替换任意一份 IFC。每份最多 64 MiB。</p>
    </div><button className="btn btn-primary" type="button" disabled={live.busy || !live.valid}
      onClick={() => void live.run()}><Icon name="play" size={16}/>{live.busy ? '正在核验' : '核验这两版'}</button></header>
    {capability.presets?.demo && <label className="bim-live-preset">示例版本
      <select aria-label="选择示例版本" value={preset} onChange={e => live.choosePreset(e.target.value as BimPreset)}>
        <option value="d1">{capability.presets.d1?.label ?? 'D1 门高'}</option>
        <option value="demo">门窗集中修订</option>
      </select></label>}
    <div className="bim-live-inputs">{sides.map(side => <ModelInput side={side} key={preset + side}
      example={capability.presets?.[preset]?.samples[side] ?? capability.defaults?.[side] ?? bastide[side]} file={files[side]} replace={replace}/>)}</div>
    <p role="status" aria-live="polite" className="bim-live-status">
      {running ? activity[state.phase as keyof typeof activity] : state.phase === 'done' ? 'K1 已完成本次核验。' : ''}
    </p>
    {state.phase === 'error' && <div className="bim-live-error" role="alert">
      <strong>本次核验未完成</strong><p>{state.message}</p>
      {state.resumeId ? <button className="btn btn-secondary" type="button" onClick={() => void live.run(state.resumeId)}>重新读取本次状态</button>
        : <p>检查所选文件和 K1 连接后，可以再次核验。</p>}
      <a className="bim-source-link" href="/api/bim/live/connection" target="_blank" rel="noopener noreferrer">连接原 K1 工作台</a>
    </div>}
    {state.phase === 'done' && <LiveResult id={state.id} result={state.result} evidenceSha={state.evidenceSha}/>}
  </section>;
}
