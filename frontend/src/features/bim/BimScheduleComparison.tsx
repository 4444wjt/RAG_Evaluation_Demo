import archive from '../../fixtures/bastide/schedule-comparison.json';
import type { LiveBimResult, LiveChange } from '../../api/bimLive';
import './bim-schedule.css';

type Pair = typeof archive.pairs[number];
type Edition = Pair['old'];
type Reference = Pair['changes'][number];
type Verdict = '两版相符' | '缺参考' | '与表不符' | '未匹配归档';

function editionUrl(edition: Edition) {
  return 'https://github.com/maccman/homespec/blob/' + edition.revision
    + '/projects/bastide_montfuron/deliverables/schedules/openings.csv';
}

function ReferenceLine({ edition, line, label }: { edition: Edition; line: number; label: string }) {
  const original = edition.lines.find(entry => entry.line === line);
  return <div className="bim-schedule-line">
    <a className="bim-source-link" href={editionUrl(edition) + '?plain=1#L' + line} target="_blank" rel="noopener noreferrer">
      {label}门窗表第 {line} 行</a>
    {original && <pre tabIndex={0}><code>{original.raw}</code></pre>}
  </div>;
}

function check(change: LiveChange, reference?: Reference): Verdict {
  if (!reference) return '未匹配归档';
  if (reference.tableBefore === null || reference.tableAfter === null) return '缺参考';
  return reference.tableBefore === change.before_mm && reference.tableAfter === change.after_mm ? '两版相符' : '与表不符';
}

function checkRows(pair: Pair, changes: LiveChange[]) {
  const unused = new Set<Reference>(pair.changes);
  const rows = changes.map(change => {
    const ref = pair.changes.find(r => unused.has(r) && r.element === change.element && r.kind === change.kind
      && r.dimension === change.dimension && r.before === change.before_mm && r.after === change.after_mm);
    if (ref) unused.delete(ref);
    return { change, ref, verdict: check(change, ref) };
  });
  return { rows, unmatchedArchive: unused.size };
}

function exampleFirst(change: LiveChange) {
  if (change.element === 'D1' && change.kind === 'door' && change.dimension === 'clear_width') return 0;
  if (change.element === 'N4' && change.kind === 'window' && change.dimension === 'width') return 1;
  return 2;
}

export function BimScheduleComparison({ result, label }: { result: LiveBimResult; label: (change: LiveChange) => string }) {
  const pair = archive.pairs.find(p => p.old.ifcSha256 === result.inputs.old.sha256.toLowerCase()
    && p.new.ifcSha256 === result.inputs.new.sha256.toLowerCase());
  if (!pair) return null;
  const { rows, unmatchedArchive } = checkRows(pair, result.changes);
  const counts = { '两版相符': 0, '缺参考': 0, '与表不符': 0, '未匹配归档': 0 };
  for (const row of rows) counts[row.verdict]++;
  rows.sort((a,b) => exampleFirst(a.change) - exampleFirst(b.change));
  return <details className="bim-schedule-check">
    <summary><strong>门窗表对照（归档）</strong>
      <span>本次 {rows.length} 项 · 两版相符 {counts['两版相符']} 项 · 缺参考 {counts['缺参考']} 项
        {counts['与表不符'] > 0 && ' · 与表不符 ' + counts['与表不符'] + ' 项'}
        {counts['未匹配归档'] > 0 && ' · 未匹配归档 ' + counts['未匹配归档'] + ' 项'}</span>
    </summary>
    <p>已按两份 IFC 的指纹匹配归档。表值来自各自版本的 <code>openings.csv</code>，单位为毫米。</p>
    {unmatchedArchive > 0 && <p>另有 {unmatchedArchive} 项归档变化未在本次结果中匹配。</p>}
    {rows.length > 0 && <div className="bim-table-scroll"><table className="bim-grid-table bim-live-table">
      <caption>本次模型与归档门窗表（毫米）</caption>
      <thead><tr><th scope="col">构件 / 尺寸</th><th scope="col">本次模型</th><th scope="col">归档门窗表</th><th scope="col">核对结果</th></tr></thead>
      <tbody>{rows.map(({ change, ref, verdict }, i) => <tr key={i}>
        <th scope="row"><strong>{label(change)}</strong>{ref && <details className="bim-live-lines">
          <summary>{'查看 ' + label(change) + ' 的门窗表原行'}</summary>
          <ReferenceLine edition={pair.old} line={ref.oldLine} label="旧版"/>
          <ReferenceLine edition={pair.new} line={ref.newLine} label="新版"/>
        </details>}</th>
        <td>{change.before_mm} → {change.after_mm}</td>
        <td>{ref ? (ref.tableBefore ?? '未列') + ' → ' + (ref.tableAfter ?? '未列') : '—'}</td><td>{verdict}</td>
      </tr>)}</tbody>
    </table></div>}
    <details className="bim-schedule-sources"><summary>原表版本与指纹</summary>
      {([['旧版', pair.old], ['新版', pair.new]] as const).map(([side, edition]) => <div key={side}>
        <a className="bim-source-link" href={editionUrl(edition)} target="_blank" rel="noopener noreferrer">{side}原表 · {edition.revision.slice(0, 8)}</a>
        <code>SHA-256 {edition.scheduleSha256}</code>
        <p>表头</p><pre tabIndex={0}><code>{edition.header}</code></pre>
      </div>)}
      <div>P-091 核对表 <code>changes.csv</code><code>SHA-256 {archive.changesCsvSha256}</code></div>
    </details>
  </details>;
}
