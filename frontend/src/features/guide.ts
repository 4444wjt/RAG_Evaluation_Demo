import { driver } from 'driver.js';
import type { DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import './guide.css';

/** First-visit tutorial, built on driver.js (MIT): walks through running one evaluation, one sentence per step. */
const SEEN_KEY = 'veriscope.guide.v1';

export function guideSeen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
}

function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked: the tutorial simply shows again next time */ }
}

const shown = (selector: string) => {
  const element = document.querySelector(selector);
  return element !== null && element.getClientRects().length > 0;
};

/** Waits (up to about 2 s) for a view change to render the next target, then continues. */
const whenShown = (selector: string, then: () => void, tries = 40) => {
  if (shown(selector) || tries <= 0) { then(); return; }
  window.setTimeout(() => whenShown(selector, then, tries - 1), 50);
};

export function startGuide({ recognition, goWorkspace }: { recognition: boolean; goWorkspace: () => void }) {
  const steps: DriveStep[] = [
    { element: '[data-guide="new"]', popover: {
      title: '第 1 步：新建评测', description: '点「新建评测」，进入评测工作区。', side: 'bottom', align: 'end',
      onNextClick: (_element, _step, { driver: tour }) => { goWorkspace(); whenShown('.workspace-source-switch', () => tour.moveNext()); },
    } },
    { element: '.workspace-source-switch', popover: {
      title: '第 2 步：选资料', description: recognition ? '用示例、上传文件，或把扫描件和录音识别成文字。' : '用示例，或上传你的文件。',
      side: 'bottom', align: 'start', showButtons: ['next', 'close'],
    } },
    { element: '.workspace-testset-row', popover: { title: '第 3 步：选测试集', description: '可以自动生成题目，也可以用自己的题集。', side: 'bottom', align: 'start' } },
    { element: '.model-grid', popover: { title: '第 4 步：选模型', description: '勾选要评测的模型，可以多选对比。', side: 'top', align: 'start' } },
    { element: '[data-guide="nav-models"]', popover: { title: '列表里没有你的模型？', description: '到左侧「模型配置」登记自己的模型，再回来勾选。', side: 'right', align: 'center' } },
    { element: '.parameter-grid', popover: { title: '第 5 步：参数', description: '门槛等参数用默认值即可，需要时再调整。', side: 'top', align: 'start' } },
    { element: '.run-button', popover: { title: '第 6 步：开始评测', description: '完成后到「评测总览」看门禁结论，到「幻觉分析」逐句查出处。', side: 'top', align: 'end' } },
    { element: '[data-guide="demo"]', popover: { title: '没有模型也能试', description: '点「加载演示」，直接看一次完整的评测结果。', side: 'bottom', align: 'end' } },
    { element: '[data-guide="help"]', popover: { title: '随时重看', description: '点「使用教程」可以再看一遍。', side: 'bottom', align: 'end' } },
  ];
  const tour = driver({
    steps,
    showProgress: true, progressText: '{{current}} / {{total}}',
    nextBtnText: '下一步', prevBtnText: '上一步', doneBtnText: '开始使用',
    popoverClass: 'vs-guide', overlayOpacity: 0.55, stagePadding: 6, allowClose: true, smoothScroll: true,
    onDestroyed: markSeen,
  });
  tour.drive();
  return tour;
}
