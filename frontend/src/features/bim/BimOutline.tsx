import { SectionOutline, type OutlineEntry } from '../../components/SectionOutline';

const outline: OutlineEntry[] = [
  { id: 'bim-r2-title', label: '第二轮结果' },
  { id: 'bim-r2-scores', label: '分项计分' },
  { id: 'bim-r2-timing', label: 'K1 测速', children: [
    { id: 'bim-performance-title', label: '多核、x86 与 RVV' },
  ] },
  { id: 'bim-r2-evidence', label: '证据包' },
  { id: 'bim-hero-title', label: '首轮对照', children: [
    { id: 'bim-blind-title', label: '首轮逐题结果' },
    { id: 'bim-doors-title', label: '门的变化' },
    { id: 'bim-case-duplex', label: 'Duplex 门 A/B' },
    { id: 'bim-case-bastide', label: 'Bastide D1 净宽' },
    { id: 'bim-original-title', label: 'D1 原表' },
    { id: 'bim-pack-title', label: '首轮证据包' },
  ] },
];

const liveOutline: OutlineEntry[] = [outline[0], { id: 'bim-live-title', label: '现场核验' }, ...outline.slice(1)];

export function BimOutline({ live }: { live: boolean }) {
  return <SectionOutline entries={live ? liveOutline : outline} variant="rail"/>;
}
