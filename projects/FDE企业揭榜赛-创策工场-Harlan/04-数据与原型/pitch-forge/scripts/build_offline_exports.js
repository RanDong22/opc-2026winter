#!/usr/bin/env node
/**
 * 离线预生成正式交付物：
 * - 创策工场-星河盛典提案-v1.0.pptx / .pdf / 文案全文.md（官方参数对齐脱敏 Brief）
 * - 创策工场-新车发布嘉年华提案-复跑样例.pptx / .pdf / 文案全文.md（第 2 份异行业 Brief）
 *
 * 用法（在 pitch-forge 目录下执行）：
 *   node scripts/build_offline_exports.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXPORTS = path.join(ROOT, 'exports');
fs.mkdirSync(EXPORTS, { recursive: true });

const core = require(path.join(ROOT, 'assets', 'core.js'));
const pipeline = require(path.join(ROOT, 'assets', 'pipeline.js'));
const pptBuilder = require(path.join(ROOT, 'assets', 'ppt-builder.js'));
const PF_DATA = require(path.join(ROOT, 'data', 'briefs.js'));

const IMAGES_BASE64 = {};
for (const v of PF_DATA.visuals) {
  const embedRel = v.file.replace('assets/visuals/', 'assets/visuals/embed/').replace(/\.png$/i, '.jpg');
  const absEmbed = path.join(ROOT, embedRel);
  const abs = fs.existsSync(absEmbed) ? absEmbed : path.join(ROOT, v.file);
  if (fs.existsSync(abs)) {
    const mime = abs.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    IMAGES_BASE64[v.file] = 'data:' + mime + ';base64,' + fs.readFileSync(abs).toString('base64');
  }
}

const SOFFICE = process.env.SOFFICE_PATH ||
  'C:\\Users\\yx\\.office-raccoon\\user-data\\render-runtime\\libreoffice\\26.8.1-r3-b7fd6305236e83f5\\bin\\soffice.EXE';

async function buildOne(spec) {
  const t0 = Date.now();
  const brief = core.parseBrief(spec.briefText);
  const proposal = pipeline.generateProposal(brief, spec.directionId || 'galaxy');
  const slides = pipeline.generateSlides(proposal);
  proposal.slides = slides;

  const pptxBase64 = await pptBuilder.buildPptxBase64(proposal, IMAGES_BASE64, slides);
  const pptxPath = path.join(EXPORTS, spec.baseName + '.pptx');
  fs.writeFileSync(pptxPath, Buffer.from(pptxBase64, 'base64'));

  const md = pipeline.buildMarkdown(proposal);
  const mdPath = path.join(EXPORTS, spec.mdName);
  fs.writeFileSync(mdPath, md, 'utf8');

  // Convert PPTX -> PDF via LibreOffice
  execFileSync(SOFFICE, ['--headless', '--convert-to', 'pdf', '--outdir', EXPORTS, pptxPath], {
    timeout: 180000,
    stdio: 'pipe'
  });
  const pdfPath = path.join(EXPORTS, spec.baseName + '.pdf');
  if (!fs.existsSync(pdfPath)) {
    throw new Error('PDF conversion failed: ' + pdfPath);
  }

  const ms = Date.now() - t0;
  console.log(JSON.stringify({
    name: spec.baseName,
    briefPeople: brief.peopleTotal,
    briefBudgetWan: brief.budgetTotalWan,
    direction: proposal.direction.name,
    slidesCount: slides.length,
    rubricScore: proposal.rubric ? proposal.rubric.score : null,
    markdownChars: md.length,
    pptxBytes: fs.statSync(pptxPath).size,
    pdfBytes: fs.statSync(pdfPath).size,
    durationMs: ms
  }, null, 2));
  return { proposal, slides, brief, durationMs: ms, pptxPath, pdfPath, mdPath };
}

(async function main() {
  const official = await buildOne({
    briefText: PF_DATA.officialBriefText,
    directionId: 'galaxy',
    baseName: '创策工场-星河盛典提案-v1.0',
    mdName: '创策工场-星河盛典提案-文案全文.md'
  });
  const second = await buildOne({
    briefText: PF_DATA.secondBriefText,
    directionId: 'auto',
    baseName: '创策工场-新车发布嘉年华提案-复跑样例',
    mdName: '创策工场-新车发布嘉年华提案-文案全文.md'
  });

  // 保存项目 JSON 交接样例（供导入恢复演示与验收）
  for (const [fileName, data] of [
    ['创策工场-星河盛典项目交接-v1.0.json', official],
    ['创策工场-新车发布嘉年华项目交接.json', second]
  ]) {
    const d = data.proposal;
    const exportState = {
      appVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      briefText: data.brief.rawText,
      brief: data.brief,
      proposal: data.proposal,
      directionId: d.direction.id,
      role: 'account',
      budgetItems: d.budget.items,
      slides: data.slides,
      gates: {
        brief: { status: 'approved', comment: '' },
        copy: { status: 'approved', comment: '' },
        visual: { status: 'approved', comment: '' },
        ppt: { status: 'approved', comment: '' },
        delivery: { status: 'approved', comment: '' }
      },
      revisions: []
    };
    fs.writeFileSync(path.join(EXPORTS, fileName), JSON.stringify(exportState, null, 2), 'utf8');
  }
  console.log('ALL EXPORTS BUILT OK');
})().catch(err => {
  console.error('BUILD FAILED:', err);
  process.exit(1);
});
