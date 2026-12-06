import { useState } from 'react';
import { bimEvidenceUrl } from '../../api/bimLive';

type Member = { name: string; size: number; compressed: number; offset: number; method: number };
type Archive = { members: Member[]; manifest: string; size: number };
const descriptions: Record<string,string> = {
  'result.json':'本次核验结果', 'sources.json':'两版 IFC 原文', 'execution.json':'实板运行回执',
  'inputs.json':'输入文件指纹', 'uname-m.txt':'处理器架构', 'cpuinfo.txt':'CPU 信息',
  'command.txt':'执行命令', 'terminal.log':'终端输出', 'SHA256SUMS.txt':'文件指纹清单',
};

export function zipMembers(bytes: ArrayBuffer): Member[] {
  const data = new DataView(bytes);
  let end = bytes.byteLength - 22;
  const lower = Math.max(0, end - 65535);
  while (end >= lower && data.getUint32(end,true) !== 0x06054b50) end--;
  if (end < lower) throw Error('ZIP 结尾不完整。');
  const count = data.getUint16(end+10,true);
  let pos = data.getUint32(end+16,true);
  if (count > 256 || pos > end) throw Error('证据包文件目录无效。');
  const items: Member[] = [];
  for (let i=0; i<count; i++) {
    if (pos+46 > end || data.getUint32(pos,true) !== 0x02014b50) throw Error('ZIP 文件目录不完整。');
    const length = data.getUint16(pos+28,true);
    const next = pos+46+length+data.getUint16(pos+30,true)+data.getUint16(pos+32,true);
    if (next > end) throw Error('ZIP 文件名不完整。');
    const name = new TextDecoder().decode(new Uint8Array(bytes,pos+46,length));
    items.push({name, size:data.getUint32(pos+24,true), compressed:data.getUint32(pos+20,true),
      offset:data.getUint32(pos+42,true), method:data.getUint16(pos+10,true)});
    pos = next;
  }
  return items;
}

async function readArchive(id: string, expected: string): Promise<Archive> {
  const response = await fetch(bimEvidenceUrl(id),{cache:'no-store'});
  if (!response.ok) throw Error('无法读取本次证据包。');
  const bytes = await response.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if (digest !== expected) throw Error('证据包指纹与本次运行不同。');
  const members = zipMembers(bytes);
  const member = members.find(m=>m.name==='SHA256SUMS.txt');
  if (!member || member.size>1024*1024) throw Error('证据包缺少可读指纹清单。');
  const data = new DataView(bytes), at = member.offset;
  if (data.getUint32(at,true)!==0x04034b50) throw Error('指纹清单位置无效。');
  const start = at+30+data.getUint16(at+26,true)+data.getUint16(at+28,true);
  if (start+member.compressed>bytes.byteLength) throw Error('指纹清单内容不完整。');
  const blob = new Blob([bytes.slice(start,start+member.compressed)]);
  let manifest: string;
  if (member.method===0) manifest=await blob.text();
  else if (member.method===8) manifest=await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  else throw Error('浏览器暂不能读取此压缩格式。');
  return {members,manifest,size:bytes.byteLength};
}

export function BimRunArchive({id,sha}:{id:string;sha:string}) {
  const [archive,setArchive] = useState<Archive>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function open() {
    if (busy || archive) return;
    setBusy(true); setError('');
    try { setArchive(await readArchive(id,sha)); }
    catch(e) { setError(e instanceof Error?e.message:'证据包读取失败，请收起后重试。'); }
    finally { setBusy(false); }
  }
  return <details className="bim-package-index" onToggle={e=>{if(e.currentTarget.open) void open();}}>
    <summary>查看本次证据包清单</summary>
    {busy&&<p role="status">正在读取 ZIP 并核对指纹…</p>}
    {error&&<p role="alert">{error}</p>}
    {archive&&<div className="bim-package-body">
      <h4>本次证据包 · {archive.members.length} 个文件</h4>
      <p>运行编号 <code>{id}</code>　{archive.size.toLocaleString('zh-CN')} 字节</p>
      <p>已核对 SHA-256　<code>{sha}</code></p>
      <table className="bim-grid-table"><caption className="sr-only">证据包文件</caption>
        <thead><tr><th>包内文件</th><th>内容</th><th>字节</th></tr></thead>
        <tbody>{archive.members.filter(m=>descriptions[m.name]).map(m=><tr key={m.name}>
          <td><code>{m.name}</code></td><td>{descriptions[m.name]}</td><td>{m.size.toLocaleString('zh-CN')}</td></tr>)}</tbody>
      </table>
      <details><summary>展开 SHA256SUMS.txt 原文</summary><pre className="bim-raw">{archive.manifest}</pre></details>
    </div>}
  </details>;
}
