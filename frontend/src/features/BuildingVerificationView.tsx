import result from '../fixtures/bastide/D1.json';
import resultUrl from '../fixtures/bastide/D1.json?url&no-inline';
import { Icon } from '../components/Icon';
import { jumpToSection } from '../components/SectionOutline';
import { BimBlindResults } from './bim/BimBlindResults';
import { BimDoorCases } from './bim/BimDoorCases';
import { BimEvidence } from './bim/BimEvidence';
import { BimHero } from './bim/BimHero';
import { BimOutline } from './bim/BimOutline';
import { BimPerformance } from './bim/BimPerformance';
import { BimLiveVerification } from './bim/BimLiveVerification';
import { useBimLive } from './bim/useBimLive';
import { RoundTwoHero, RoundTwoScores, RoundTwoTiming, RoundTwoEvidence } from './bim/BimRoundTwo';
import './building-verification.css';

const dimensions = [
  { key: 'door_opening', label: '门洞宽' },
  { key: 'clear_opening', label: '净宽' },
] as const;
const revisions = [['before', '旧版'], ['after', '新版']] as const;
// SHA-256 recorded for outputs/01-single-door/D1.json by the K1 run.
const resultSha256 = '27c42f8f95599be5f7fd4a83a72caa9fcd971dd194dc007e34bda6277d8dd9ff';

function signed(value: number | null) {
  if (value === null) return '未记录';
  return value > 0 ? `+${value}` : String(value);
}

/** The archived K1 D1 run: original board JSON, IFC and schedule links. Kept as it was. */
function D1OriginalCard() {
  const { before, after } = result.versions;
  return <div className="bim-d1">
    <section className="bim-card" aria-labelledby="bim-door">
      <header className="bim-subject">
        <div>
          <p className="bim-project" lang="fr">Bastide de Montfuron</p>
          <h2 id="bim-door">{result.door_id} 拱门</h2>
          <p className="bim-meta">宿主墙 <strong>{after.schedule.host_wall}</strong><span aria-hidden="true"> · </span>{after.ifc.schema}</p>
        </div>
        <div className="bim-change">
          <span>净宽变化</span>
          <strong>{signed(result.ifc_delta_mm.clear_opening)} <small>mm</small></strong>
        </div>
      </header>
      <table className="bim-table">
        <caption>模型与门窗表对照<span>单位 mm</span></caption>
        <colgroup><col/></colgroup><colgroup span={2}/><colgroup span={2}/><colgroup><col/></colgroup>
        <thead>
          <tr><th scope="col" rowSpan={2}>尺寸</th><th scope="colgroup" colSpan={2}>旧版</th><th scope="colgroup" colSpan={2}>新版</th><th scope="col" rowSpan={2}>变化</th></tr>
          <tr><th scope="col">IFC</th><th scope="col">门窗表</th><th scope="col">IFC</th><th scope="col">门窗表</th></tr>
        </thead>
        <tbody>{dimensions.map(({ key, label }) => <tr key={key}>
          <th scope="row">{label}</th>
          <td>{before.comparison[key].ifc_mm ?? '未记录'}</td><td>{before.comparison[key].schedule_mm ?? '未记录'}</td>
          <td>{after.comparison[key].ifc_mm ?? '未记录'}</td><td>{after.comparison[key].schedule_mm ?? '未记录'}</td>
          <td className={result.ifc_delta_mm[key] ? 'bim-delta' : undefined}>{signed(result.ifc_delta_mm[key])}</td>
        </tr>)}</tbody>
      </table>
      <div className="bim-source-bar">
        <p>模型与门窗表均由 HomeSpec 导出，记录的是设计尺寸。</p>
        <a className="btn btn-secondary" href={resultUrl} download="D1.json"><Icon name="file" size={16}/>下载板端原始 JSON</a>
      </div>
    </section>

    <details className="bim-card bim-evidence">
      <summary>查看构件与版本依据</summary>
      <p className="bim-explanation">{result.same_global_id ? '两版的 GlobalId 相同。' : '两版的 GlobalId 不同。'}K1 在各版按门号 {result.door_id} 定位，再核对宿主墙 {after.schedule.host_wall}。门洞宽和净宽分别取自 <code>HouseSpec.width</code> 和 <code>HouseSpec.clear_width</code>。</p>
      <div className="bim-editions">{revisions.map(([key, label]) => {
        const { ifc, schedule } = result.versions[key];
        const sha = result.revisions[key];
        const root = `https://github.com/maccman/homespec/blob/${sha}/projects/bastide_montfuron/deliverables`;
        return <section key={key} aria-label={`${label}来源`}>
          <h3>{label}<code>{sha.slice(0, 7)}</code></h3>
          <dl>
            <dt>GlobalId</dt><dd><code>{ifc.global_id}</code></dd>
            <dt>标准 OverallWidth</dt><dd>{ifc.overall_width_mm === null ? '未填写' : `${ifc.overall_width_mm} mm`}</dd>
            <dt>门洞宽 / 净宽属性</dt><dd>#{ifc.house_spec.width.property_step} / #{ifc.house_spec.clear_width.property_step}</dd>
          </dl>
          <div className="bim-source-links">
            <a href={`${root}/house.ifc`} target="_blank" rel="noopener noreferrer">IFC 原件</a>
            <a href={`${root}/schedules/openings.csv?plain=1#L${schedule.line}`} target="_blank" rel="noopener noreferrer">门窗表第 {schedule.line} 行</a>
          </div>
        </section>;
      })}</div>
      <div className="bim-fingerprint"><span>板端 JSON 的 SHA-256</span><code>{resultSha256}</code><span>下载后用 <code>sha256sum D1.json</code> 核对文件字节。</span></div>
    </details>
  </div>;
}

export function BuildingVerificationView() {
  const live = useBimLive();
  return <div className="bim-view">
    <RoundTwoHero>
      {live.capability.enabled && <div className="bim-live-actions">
        <button type="button" className="btn btn-primary" disabled={live.busy || !live.valid} onClick={() => {
          jumpToSection('bim-live-title'); void live.run();
        }}><Icon name="play" size={16}/>{live.busy ? 'K1 核验中' : '在 K1 上核验'}</button>
        <button type="button" className="btn btn-secondary" onClick={() => jumpToSection('bim-live-title')}>选择 IFC 文件</button>
      </div>}
      {live.probeFailed && <p className="bim-live-offline">现场核验服务暂未连通。<button type="button" onClick={live.retryProbe}>重新检查连接</button>
        <a className="bim-source-link" href="/api/bim/live/connection" target="_blank" rel="noopener noreferrer">连接原 K1 工作台</a></p>}
    </RoundTwoHero>
    <BimOutline live={live.capability.enabled}/>
    <div className="bim-sections">
      {live.capability.enabled && <BimLiveVerification live={live}/>}
      <RoundTwoScores/>
      <RoundTwoTiming/>
      <BimPerformance/>
      <RoundTwoEvidence/>
      <BimHero/>
      <BimBlindResults/>
      <BimDoorCases/>
      <details className="bim-more bim-legacy">
        <summary id="bim-original-title"><Icon name="chevron" size={14}/><span className="bim-archive-label">归档</span>查看 D1 门原始对照表和下载</summary>
        <D1OriginalCard/>
      </details>
      <BimEvidence/>
    </div>
  </div>;
}
