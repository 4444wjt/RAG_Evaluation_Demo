import type { CSSProperties } from 'react';
import { Icon } from '../../components/Icon';
import { caseSummary, documentChecks, fieldLabel, fileName, lookback, mm, modelChanges, versionLabel, type StepRecord } from './bimData';

type Check = { property: string; quote: string; document_mm: string; model_mm: string; equal: boolean };
type DocRow = {
  case: string;
  version: string;
  source: { file: string; line?: number };
  document: { id: string; guid?: string; text?: string; document?: { element_id: string; field: string; value_mm: string } };
  result: { id: string; component: string; revision: string; prediction: string; checks: Check[] };
};
type Verdict = { tone: 'ok' | 'bad' | 'review'; label: string; detail: string };

const docRows: DocRow[] = documentChecks.rows;
const duplexDocs = docRows.filter((row) => row.case === 'Duplex');
const bastideDocs = docRows.filter((row) => row.case === 'Bastide D1');
const duplexDoors = caseSummary.duplex;
const doorByGuid = Object.fromEntries(duplexDoors.map((door) => [door.guid, door]));
const zh = (value: number) => value.toLocaleString('zh-CN');

/** Wording only. The verdict itself is the K1 prediction in document-checks.json. */
function verdictOf(row: DocRow): Verdict {
  const check = row.result.checks[0];
  if (row.result.prediction === 'review' || !check) return { tone: 'review', label: '转人工', detail: '没有下结论，转人工复核。' };
  const normalized = `${mm(check.document_mm)} mm`;
  // Only spell out the conversion when the sentence used another unit, e.g. "125 cm".
  const converted = check.quote.replace(/\s+/g, '') === normalized.replace(/\s+/g, '') ? '' : `${check.quote} 合 ${normalized}，`;
  const model = `${versionLabel[row.result.revision] ?? ''}模型`;
  const value = `${mm(check.model_mm)} mm`;
  if (row.result.prediction === 'correct') return { tone: 'ok', label: '一致', detail: `${converted}${model}也是 ${value}。` };
  const door = doorByGuid[row.result.component];
  const stale = door !== undefined && Number(check.document_mm) === door.old.width_mm && door.old.width_mm !== door.new.width_mm;
  return stale
    ? { tone: 'bad', label: '已过期', detail: `${converted}这是旧版宽度，${model}已是 ${value}。` }
    : { tone: 'bad', label: '不一致', detail: `${converted}${model}是 ${value}。` };
}

function docText(row: DocRow) {
  if (row.document.text) return row.document.text;
  const field = row.document.document;
  if (!field) return row.document.id;
  return `${versionLabel[row.result.revision] ?? ''}门窗表第 ${row.source.line} 行：${field.element_id} ${fieldLabel[field.field] ?? field.field} ${field.value_mm} mm`;
}

function Dimension({ label, before, after, scale }: { label: string; before: number; after: number; scale: number }) {
  const delta = after - before;
  const change = delta === 0 ? '未变' : delta > 0 ? `加宽 ${delta} mm` : `改窄 ${-delta} mm`;
  return <div className={`bim-dim${delta ? ' is-changed' : ''}`}>
    <p className="bim-dim-head"><strong>{label}</strong><span>{change}</span></p>
    {([['旧版', before], ['新版', after]] as const).map(([version, value]) => {
      const isNew = version === '新版' && delta !== 0;
      return <div className="bim-dim-row" key={version}>
        <span className="bim-dim-ver">{version}</span>
        <div className="bim-dim-track">
          {isNew && <span className={`bim-dim-delta ${delta > 0 ? 'is-wider' : 'is-narrower'}`} aria-hidden="true"
            style={{ '--from': Math.min(before, after) / scale, '--span': Math.abs(delta) / scale } as CSSProperties}/>}
          <span className={`bim-dim-line${isNew ? ' is-new' : ''}`} style={{ '--w': value / scale } as CSSProperties}>
            <i className="bim-dim-tick" aria-hidden="true"/><i className="bim-dim-tick is-end" aria-hidden="true"/>
            <span className="bim-dim-value">{value} mm</span>
          </span>
        </div>
      </div>;
    })}
  </div>;
}

function DocChecks({ rows }: { rows: DocRow[] }) {
  return <ul className="bim-docs">{rows.map((row) => {
    const verdict = verdictOf(row);
    return <li key={`${row.case}-${row.document.id}`} className={`bim-doc bim-doc--${verdict.tone}`}>
      <Icon name={verdict.tone === 'ok' ? 'check' : 'alert'} size={18}/>
      <p className="bim-doc-text">{docText(row)}</p>
      <p className="bim-doc-result"><strong>{verdict.label}</strong>{verdict.detail}</p>
    </li>;
  })}</ul>;
}

function RawRecord({ caption, text }: { caption: string; text: string | undefined }) {
  if (!text) return null;
  return <figure className="bim-raw-figure"><figcaption>{caption}</figcaption><pre className="bim-raw"><code>{text}</code></pre></figure>;
}

function Step({ n, children }: { n: number; children: string }) {
  return <h4 className="bim-step-title"><span className="bim-step" aria-hidden="true">{n}</span>{children}</h4>;
}

function DuplexCase() {
  const changed = duplexDoors.filter((door) => door.old.width_mm !== door.new.width_mm);
  const unchanged = duplexDoors.filter((door) => door.old.width_mm === door.new.width_mm);
  const scale = Math.max(...duplexDoors.flatMap((door) => [door.old.width_mm, door.new.width_mm]));
  const comparison = modelChanges.duplex.step_instance_comparison;
  const verdicts = duplexDocs.map(verdictOf);
  const stale = verdicts.filter((verdict) => verdict.label === '已过期').length;
  const otherBad = verdicts.filter((verdict) => verdict.label === '不一致').length;
  const kept = verdicts.filter((verdict) => verdict.tone === 'ok').length;
  const models = lookback.duplex.models;
  const records = { old: models.old.records as Record<string, StepRecord>, new: models.new.records as Record<string, StepRecord> };
  const unitRecord = models.old.unit_path[models.old.unit_path.length - 1];
  const unitHint = `IFCDOOR 记录的最后一个数是门的总宽${Number(models.old.units_to_metres) === 1 && Number(models.new.units_to_metres) === 1 && unitRecord ? `，两版的长度单位都是米（#${unitRecord.step}）` : ''}。`;
  const change = (door: (typeof duplexDoors)[number]) => {
    const delta = door.new.width_mm - door.old.width_mm;
    return `${door.alias}${delta > 0 ? '加宽' : '改窄'} ${Math.abs(delta)} mm`;
  };
  return <article className="bim-case" aria-labelledby="bim-case-duplex">
    <h3 id="bim-case-duplex" tabIndex={-1}>Duplex：{[...changed.map(change), ...unchanged.map((door) => `${door.alias}不变`)].join('，')}</h3>
    <p className="bim-case-summary">
      {`本例新版只改了${changed.map((door) => `${door.alias}的总宽`).join('、')}。`}
    </p>

    <Step n={1}>模型变化</Step>
    <div className="bim-dims">{duplexDoors.map((door) => <Dimension key={door.guid} label={`${door.alias}总宽`} before={door.old.width_mm} after={door.new.width_mm} scale={scale}/>)}</div>

    <Step n={2}>文档核对</Step>
    <p className="bim-case-note">
      {duplexDocs.length} 句说明里，{stale > 0 && `${stale} 句还写着旧宽度，`}{otherBad > 0 && `${otherBad} 句与新版不符，`}{kept} 句与新版一致。
    </p>
    <DocChecks rows={duplexDocs}/>

    <Step n={3}>原文出处</Step>
    <details className="bim-more bim-case-more">
      <summary><Icon name="chevron" size={14}/>查看文档行和 IFC 原始记录</summary>
      <div className="bim-more-body">
        <div className="bim-table-scroll">
          <table className="bim-grid-table">
            <caption>每句说明对应的文档行和模型记录</caption>
            <thead><tr><th scope="col">句子</th><th scope="col">文档位置</th><th scope="col">对应的门</th><th scope="col">旧版模型</th><th scope="col">新版模型</th></tr></thead>
            <tbody>{lookback.duplex.rows.map((row) => <tr key={row.id}>
              <th scope="row">{row.id}</th><td>第 {row.physical_line} 行</td><td>{doorByGuid[row.guid]?.alias ?? row.guid}</td>
              <td>#{row.before.step}，{mm(row.before.mm)} mm</td><td>#{row.after.step}，{mm(row.after.mm)} mm</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="bim-more-hint">两版各有 {zh(comparison.old_total)} 条模型记录，只有 {comparison.ids.changed.map(id => `#${id}`).join('、')} 不同。{unitHint}</p>
        {(['old', 'new'] as const).map((version) => <div key={version} className="bim-raw-group">
          {Object.values(records[version]).map((record) => {
            const alias = duplexDoors.find((door) => record.text.includes(door.guid))?.alias;
            return <RawRecord key={record.step} caption={`${versionLabel[version]} IFC 第 ${record.line_start} 行${alias ? `，${alias}` : ''}`} text={record.text}/>;
          })}
        </div>)}
        <p className="bim-hashes-title">来源文件的 SHA-256</p>
        <dl className="bim-hashes">
          <div><dt>说明文档 {fileName(lookback.duplex.rows[0]?.original_doc_file ?? '')}</dt><dd><code>{lookback.duplex.source_document_sha256}</code></dd></div>
          <div><dt>旧版模型 {fileName(models.old.file.file)}</dt><dd><code>{models.old.file.sha256}</code></dd></div>
          <div><dt>新版模型 {fileName(models.new.file.file)}</dt><dd><code>{models.new.file.sha256}</code></dd></div>
        </dl>
      </div>
    </details>
  </article>;
}

function BastideCase() {
  const fields = caseSummary.bastide_D1_fields_mm;
  const opening = { before: Number(fields.before.width_mm), after: Number(fields.after.width_mm) };
  const clear = { before: Number(fields.before.clear_width_mm), after: Number(fields.after.clear_width_mm) };
  const scale = Math.max(opening.before, opening.after, clear.before, clear.after);
  const clearDelta = clear.after - clear.before;
  const consistent = bastideDocs.filter((row) => row.result.prediction === 'correct').length;
  const sides = (['before', 'after'] as const).map((version) => {
    const side = lookback.bastide[version];
    const records = side.records as Record<string, StepRecord>;
    return { version, side, width: records[String(side.paths.width.property)], clearWidth: records[String(side.paths.clear_width.property)] };
  });
  return <article className="bim-case" aria-labelledby="bim-case-bastide">
    <h3 id="bim-case-bastide" tabIndex={-1}><span lang="fr">Bastide</span>：D1 拱门{clearDelta === 0 ? '净宽不变' : `净宽${clearDelta > 0 ? '加宽' : '改窄'} ${Math.abs(clearDelta)} mm`}</h3>
    <p className="bim-case-summary">
      公开项目的前后两版。门洞宽{opening.before === opening.after ? `保持 ${opening.after} mm` : `从 ${opening.before} mm 改为 ${opening.after} mm`}，净宽从 {clear.before} mm 改为 {clear.after} mm，门窗表也跟着改了。
    </p>

    <Step n={1}>模型变化</Step>
    <div className="bim-dims">
      <Dimension label="门洞宽" before={opening.before} after={opening.after} scale={scale}/>
      <Dimension label="净宽" before={clear.before} after={clear.after} scale={scale}/>
    </div>

    <Step n={2}>文档核对</Step>
    <p className="bim-case-note">两版门窗表共 {bastideDocs.length} 项，{consistent === bastideDocs.length ? `全部与模型一致，没有误报。` : `${consistent} 项与模型一致。`}</p>
    <DocChecks rows={bastideDocs}/>

    <Step n={3}>原文出处</Step>
    <details className="bim-more bim-case-more">
      <summary><Icon name="chevron" size={14}/>查看门窗表原行和 IFC 原始记录</summary>
      <div className="bim-more-body">
        <div className="bim-table-scroll">
          <table className="bim-grid-table">
            <caption>门窗表行与模型属性</caption>
            <thead><tr><th scope="col">版本</th><th scope="col">门窗表位置</th><th scope="col">门洞宽属性</th><th scope="col">净宽属性</th></tr></thead>
            <tbody>{sides.map(({ version, side }) => <tr key={version}>
              <th scope="row">{versionLabel[version]}</th><td>第 {side.csv.line} 行</td>
              <td>#{side.paths.width.property}，{mm(fields[version].width_mm)} mm</td><td>#{side.paths.clear_width.property}，{mm(fields[version].clear_width_mm)} mm</td>
            </tr>)}</tbody>
          </table>
        </div>
        {sides.map(({ version, side, width, clearWidth }) => <div key={version} className="bim-raw-group">
          <RawRecord caption={`${versionLabel[version]}门窗表 ${fileName(side.csv.file)} 第 ${side.csv.line} 行`} text={`${side.csv.header}\n${side.csv.original_row}`}/>
          <RawRecord caption={`${versionLabel[version]} IFC 第 ${width?.line_start} 行，门洞宽`} text={width?.text}/>
          <RawRecord caption={`${versionLabel[version]} IFC 第 ${clearWidth?.line_start} 行，净宽`} text={clearWidth?.text}/>
        </div>)}
        <p className="bim-hashes-title">来源文件的 SHA-256</p>
        <dl className="bim-hashes">
          {sides.flatMap(({ version, side }) => [
            <div key={`${version}-ifc`}><dt>{versionLabel[version]}模型 {fileName(side.file.file)}</dt><dd><code>{side.file.sha256}</code></dd></div>,
            <div key={`${version}-csv`}><dt>{versionLabel[version]}门窗表 {fileName(side.csv.file)}</dt><dd><code>{side.csv.source_sha256}</code></dd></div>,
          ])}
        </dl>
      </div>
    </details>
  </article>;
}

export function BimDoorCases() {
  return <section className="bim-section" aria-labelledby="bim-doors-title">
    <header className="bim-section-head">
      <span className="bim-archive-label">归档 · 首轮门案例</span>
      <h2 id="bim-doors-title" tabIndex={-1}>门的变化</h2>
      <p>两组模型各有一扇门改了尺寸。K1 先找出模型里的变化，再逐句核对文档，最后查回原文出处。</p>
    </header>
    <div className="bim-cases">
      <DuplexCase/>
      <BastideCase/>
    </div>
  </section>;
}
