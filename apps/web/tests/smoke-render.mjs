/**
 * Smoke render bằng react-dom/server — chạy hoàn toàn trong tiến trình Node,
 * không cần esbuild nên dùng được trong môi trường sandbox chặn spawn tiến trình con.
 *
 * Cách chạy (từ apps/web):
 *   1) node <node24>\node_modules\typescript\bin\tsc -p tsconfig.json ^
 *        --noEmit false --outDir .smoke-out --sourceMap false --declaration false
 *   2) node tests/smoke-render.mjs
 *
 * Script kiểm tra: App render được ở trạng thái rỗng, các panel nhận dữ liệu typed,
 * Markdown được escape (không chèn HTML thô), link tải tệp đúng mẫu /api/export/:id/:name.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

globalThis.window = {
  localStorage: {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  },
  setTimeout: () => 0,
  clearTimeout: () => undefined,
};

const { default: App } = await import('../.smoke-out/src/App.js');
const { default: ResultsPanel } = await import('../.smoke-out/src/components/ResultsPanel.js');
const { default: AnalysisPanel } = await import('../.smoke-out/src/components/AnalysisPanel.js');
const { default: ChangesPanel } = await import('../.smoke-out/src/components/ChangesPanel.js');
const { default: ExportPanel } = await import('../.smoke-out/src/components/ExportPanel.js');

const results = [];
const check = (name, condition) => {
  results.push({ name, ok: Boolean(condition) });
};

const agent = {
  mode: 'mock',
  toolCalls: [{ name: 'prepare_application', resultSummary: 'mock' }],
  message: { en: 'done', vi: 'xong' },
  cv: {
    jd: {
      role: 'Backend Developer',
      seniority: 'senior',
      yearsRequired: 3,
      mustHave: [{ skill: 'C#', canonical: 'c#', mentions: 6 }, { skill: 'SQL Server' }],
      niceToHave: [{ skill: 'Docker' }],
      keywords: ['c#'],
      languages: ['English'],
      locations: ['Ho Chi Minh'],
      company: 'ABC',
      contactEmail: '',
    },
    score: { before: 58, after: 81 },
    matchedSkills: ['C#', 'SQL Server'],
    missingSkills: ['Kubernetes'],
    changes: [
      {
        kind: 'reorder',
        where: 'Mục Dự án',
        why: 'Đẩy dự án .NET lên trước vì JD nhắc .NET 6 lần',
        evidence: 'Xây dựng hệ thống thanh toán bằng .NET',
      },
    ],
    gaps: [{ skill: 'Kubernetes', where: 'Phần kỹ năng' }],
    documents: {
      en: {
        title: 'CV — Backend Developer',
        slug: 'backend-developer',
        markdown:
          '# Nguyen Van A\n\nBackend Engineer\n\n## Experience\n\n- Built **.NET** services\n  - nested item\n- Another bullet\n\n<script>alert(1)</script>\n\n> quote line\n\n1. first\n2. second\n\n[link](https://example.com)\n',
      },
      vi: {
        title: 'CV tiếng Việt',
        slug: 'backend-developer',
        markdown: '## Kinh nghiệm\n\n- Xây dựng hệ thống',
      },
    },
    warnings: ['Không tìm thấy bộ chuyển PDF'],
  },
  letter: {
    documents: {
      en: { title: 'Letter', slug: 'backend-developer', markdown: 'Dear team,\n\nI am writing.' },
      vi: { title: 'Thư', slug: 'backend-developer', markdown: 'Kính gửi anh/chị' },
    },
    highlights: [],
    gaps: [],
    warnings: [],
  },
  warnings: [],
};

const insight = {
  jd: agent.cv.jd,
  score: { before: 58, after: 81 },
  matchedSkills: agent.cv.matchedSkills,
  missingSkills: agent.cv.missingSkills,
  gaps: agent.cv.gaps,
  source: 'analyze',
};

const appHtml = renderToStaticMarkup(createElement(App));
check('App render header', appHtml.includes('CareerPilot'));
check('App render panel bắt đầu', appHtml.includes('Ba bước để có hồ sơ khớp JD'));
check('App có CTA chính', appHtml.includes('Tạo CV + thư'));
check('App có CTA phân tích', appHtml.includes('Phân tích nhanh'));
check('App có vùng aria-live', appHtml.includes('aria-live="polite"'));
check('Label CV gắn với textarea', appHtml.includes('for="cv-text"') && appHtml.includes('id="cv-text"'));
check('Label ngôn ngữ gắn với select', appHtml.includes('for="language"'));

const analysisHtml = renderToStaticMarkup(createElement(AnalysisPanel, { insight }));
check('Điểm trước/sau hiển thị', analysisHtml.includes('>58<') && analysisHtml.includes('>81<'));
check('Delta điểm hiển thị', analysisHtml.includes('+23 điểm'));
check('Chip must-have', analysisHtml.includes('C#'));
check('Kỹ năng thiếu', analysisHtml.includes('Kubernetes'));
check('Danh sách gap', analysisHtml.includes('Gap cần bạn tự bổ sung'));

const resultsHtml = renderToStaticMarkup(
  createElement(ResultsPanel, {
    agent,
    section: 'cv',
    onSectionChange: () => undefined,
    docLang: 'en',
    onDocLangChange: () => undefined,
    language: 'both',
  }),
);
check('Markdown render tiêu đề', resultsHtml.includes('Nguyen Van A') && resultsHtml.includes('<h3'));
check('Markdown render list', resultsHtml.includes('<ul') && resultsHtml.includes('nested item'));
check('Markdown render ordered list', resultsHtml.includes('<ol'));
check('Markdown render bold', resultsHtml.includes('<strong>.NET</strong>'));
check(
  'Markdown escape HTML thô',
  !resultsHtml.includes('<script>alert') && resultsHtml.includes('&lt;script&gt;'),
);

const changesHtml = renderToStaticMarkup(createElement(ChangesPanel, { changes: agent.cv.changes }));
check('Lý do thay đổi', changesHtml.includes('Đẩy dự án .NET lên trước'));
check('Dẫn chứng', changesHtml.includes('Dẫn chứng từ CV gốc'));

const exportHtml = renderToStaticMarkup(
  createElement(ExportPanel, {
    format: 'all',
    onFormatChange: () => undefined,
    onExport: () => undefined,
    busy: false,
    disabled: false,
    documentCount: 4,
    state: {
      applicationId: 'backend-developer-abc123',
      dir: 'D:/CareerPilot-plugin/data/runtime/exports/backend-developer-abc123',
      files: [
        { name: 'cv-en.md', bytes: 2048 },
        { name: 'cv-en.docx', bytes: 12400 },
      ],
    },
  }),
);
check(
  'Link tải tệp đúng mẫu',
  exportHtml.includes('/api/export/backend-developer-abc123/cv-en.md'),
);
check('Hiển thị dung lượng', exportHtml.includes('KB'));

const emptyResults = renderToStaticMarkup(
  createElement(ResultsPanel, {
    agent: { mode: 'live', cv: {}, letter: {} },
    section: 'letter',
    onSectionChange: () => undefined,
    docLang: 'vi',
    onDocLangChange: () => undefined,
    language: 'both',
  }),
);
check('Trạng thái rỗng của kết quả', emptyResults.includes('Chưa có'));

let failed = 0;
for (const item of results) {
  if (!item.ok) failed += 1;
  console.log(`${item.ok ? 'PASS' : 'FAIL'}  ${item.name}`);
}
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed === 0 ? 0 : 1);
