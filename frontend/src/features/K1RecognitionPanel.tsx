import { useEffect, useRef, useState } from 'react';
import { readFileBytes } from '../api/parentContext';

const API = 'https://byok.dev2027.us.ci/api/k1-materials/recognition/';
const CODE = /^[a-f0-9]{64}$/;
const MAX = 10 * 1024 * 1024;
type Kind = 'asr' | 'ocr';
type Span = { start: number; end: number; start_ms?: number; end_ms?: number; box?: number[][] };
type MediaResult = { text: string; spans: Span[]; profile: 'vendor-capi' | 'original-k1-cpu';
  engine: { name: string; version: string }; input: { width?: number; height?: number }; source_sha256: string; text_sha256: string };
const errors: Record<string,string> = {
  plugin_missing:'板上的识别配置或插件不可用。', bad_input:'板端未能读取此文件，请检查格式。',
  timeout:'板端识别超时。', plugin_error:'板端识别失败。', bad_output:'板端输出格式异常。',
  binding_mismatch:'板端使用的引擎或模型与登记不一致。', input_mismatch:'识别结果与原件不一致。',
  empty_text:'没有识别出文字，请更换清晰的文件。',
};

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n=>n.toString(16).padStart(2,'0')).join('');
}
const validBox = (points: unknown): points is number[][] => Array.isArray(points) && points.length === 4
  && points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n)));
const isMillis = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

async function normalize(v: unknown, kind: Kind, sourceHash: string): Promise<MediaResult> {
  if (!v || typeof v !== 'object') throw new Error('板端识别结果不完整。');
  const item = v as Partial<MediaResult> & { schema?: string; kind?: string; status?: string };
  if (item.schema !== 'k1-media/v1' || item.kind !== kind) throw new Error('板端识别结果不完整。');
  if (item.status !== 'ok') {
    const msg = typeof item.status === 'string' && Object.hasOwn(errors,item.status) ? errors[item.status] : '板端识别未完成。';
    throw new Error(msg);
  }
  if (item.source_sha256 !== sourceHash || typeof item.text !== 'string' || !item.text.trim()
    || item.text_sha256 !== await digest(new TextEncoder().encode(item.text))) throw new Error('板端识别文本或原件校验失败。');
  if (item.profile !== (kind === 'asr' ? 'vendor-capi' : 'original-k1-cpu')
    || typeof item.engine?.name !== 'string' || typeof item.engine?.version !== 'string'
    || !item.input || !Array.isArray(item.spans)) throw new Error('板端引擎与本次识别类型不一致。');
  const length = Array.from(item.text).length;
  if (!item.spans.every(p=> p && isMillis(p.start) && isMillis(p.end) && p.end > p.start && p.end <= length
      && (kind==='asr' ? isMillis(p.start_ms) && isMillis(p.end_ms) && p.end_ms >= p.start_ms : validBox(p.box))))
    throw new Error('板端来源定位校验失败。');
  return item as MediaResult;
}

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  const a = document.createElement('a');
  a.href=url; a.download='原K1识别文字.txt'; a.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function K1RecognitionPanel({getAccess,onUseText,onBusy,disabled=false}: {getAccess:()=>string; onUseText:(file:File)=>void; onBusy?:(value:boolean)=>void; disabled?:boolean}) {
  const [file,setFile] = useState<File>();
  const [preview,setPreview] = useState<string>();
  const [result,setResult] = useState<MediaResult>();
  const [selected,select] = useState<number>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const active = useRef<AbortController | null>(null);
  const extension = file?.name.toLowerCase().split('.').at(-1) ?? '';
  const kind: Kind | undefined = ['wav','flac'].includes(extension) ? 'asr' : ['png','jpg','jpeg'].includes(extension) ? 'ocr' : undefined;
  useEffect(()=> {
    if (!file || !kind) { setPreview(undefined); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file,kind]);
  useEffect(()=>()=>active.current?.abort(),[]);

  async function recognize() {
    if (disabled || active.current || !file || !kind) return;
    const access = getAccess().trim();
    setResult(undefined); select(undefined); setError('');
    if (!CODE.test(access)) { setError('先在上方填写作品团队提供的评委访问码。'); return; }
    if (file.size===0 || file.size>MAX) { setError('请选择不超过 10 MiB 的非空文件。'); return; }
    const request = new AbortController();
    const timer=window.setTimeout(()=>request.abort(),135_000);
    active.current=request; setBusy(true); onBusy?.(true);
    try {
      const sourceSHA=await digest(await readFileBytes(file));
      const response=await fetch(API+kind+'/'+extension,{method:'POST',body:file,signal:request.signal,
        headers:{'X-VeriScope-Reviewer':access,'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
      if (!response.ok) throw new Error(response.status===403?'评委访问码无效。':
        response.status===503?'原 K1 识别服务尚未就绪；本次没有返回识别结果。':'识别未完成（HTTP '+response.status+'）。');
      const next=await normalize(await response.json(),kind,sourceSHA);
      if (!request.signal.aborted) setResult(next);
    } catch(e) {
      setError(request.signal.aborted?'识别等待超时，当前页面未收到结果。':e instanceof Error && /^[\u3000-\u9fff]/u.test(e.message)?e.message:'无法读取本次识别结果。');
    } finally { window.clearTimeout(timer); active.current=null; setBusy(false); onBusy?.(false); }
  }
  const glyphs=Array.from(result?.text || '');
  const selectedBox=selected===undefined?undefined:result?.spans[selected]?.box;
  const width=result?.input.width, height=result?.input.height;
  return <section className="audit-panel" aria-labelledby="reviewer-media-heading">
    <h3 id="reviewer-media-heading">从图片或录音提取原文</h3>
    <p>上传 PNG、JPEG、WAV 或 FLAC。识别和来源定位由原 K1 返回，音频在浏览器里回听原件。</p>
    <label className="mc-field">原始图片或录音<input aria-label="原始图片或录音" type="file" disabled={busy || disabled}
      accept=".png,.jpg,.jpeg,.wav,.flac" onChange={e=>{setResult(undefined); select(undefined);setError('');setFile(e.target.files?.[0]);}}/></label>
    <button className="btn btn-secondary" type="button" disabled={busy || disabled || !kind} onClick={()=>void recognize()}>{busy?'正在识别…':'在原 K1 上识别'}</button>
    {error && <p role="alert">{error}</p>}
    {preview && kind==='asr' && <div><audio ref={audio} controls preload="metadata" src={preview}/></div>}
    {preview && kind==='ocr' && <div style={{position:'relative',maxWidth:680}}>
      <img src={preview} alt="上传的原始图片" style={{display:'block',width:'100%'}}/>
      {selectedBox && width && height && width > 0 && height > 0 && <svg viewBox={'0 0 '+width+' '+height}
        style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}} aria-hidden="true">
        <polygon points={selectedBox.map(p=>p.join(',')).join(' ')} fill="rgba(240,185,75,.28)" stroke="#ffcc62" strokeWidth="2"/>
      </svg>}
    </div>}
    {result && <>
      <p role="status">{result.profile==='vendor-capi'?'原 K1 · 厂商 C API 转写':'原 K1 · CPU 图文识别'} · {result.engine.name} {result.engine.version}</p>
      <pre style={{whiteSpace:'pre-wrap'}}>{result.text}</pre>
      <div className="mc-field">{result.spans.map((line,index)=><button key={index} className="btn btn-ghost" type="button" aria-pressed={selected===index}
        onClick={()=>{select(index);if(kind==='asr' && audio.current && typeof line.start_ms==='number'){audio.current.currentTime=line.start_ms/1000;void audio.current.play().catch(()=>{});}}}>
        {kind==='asr' && line.start_ms!==undefined?(line.start_ms/1000).toFixed(2)+' 秒 · ':''}{glyphs.slice(line.start,line.end).join('')}</button>)}</div>
      <div className="mc-form-actions"><button className="btn btn-secondary" type="button" onClick={()=>download(result.text)}>下载识别文字</button>
        <button className="btn btn-secondary" type="button" disabled={disabled} onClick={()=>onUseText(new File([result.text],'k1-recognition.txt',{type:'text/plain'}))}>用于本次模型测评</button></div>
    </>}
  </section>;
}
