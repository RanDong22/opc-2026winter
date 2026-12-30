/* pitch-forge PPT builder (DEV-B2)
 * UMD: window.PF.ppt in browser, module.exports in Node.
 * Built on PptxGenJS 4.0.1 (13.333 x 7.5 in custom layout, no `sizing` option).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PF = root.PF || {};
    root.PF.ppt = api;
    if (typeof window !== 'undefined') {
      window.PF = window.PF || {};
      window.PF.ppt = api;
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FONT = 'Microsoft YaHei';
  const SLIDE_W = 13.333;
  const SLIDE_H = 7.5;
  const BODY_X = 0.45;
  const BODY_W = 12.43;
  const BODY_Y = 1.62;
  const FOOTER_Y = 7.08;
  const DEFAULT_IMG_W = 1600;
  const DEFAULT_IMG_H = 900;
  const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

  const INK = '1E293B';
  const MUTED = '64748B';
  const BORDER = 'E2E8F0';
  const BG = 'F5F6FB';
  const SOFT_INDIGO = 'EEF2FF';
  const DEEP_INDIGO = '3730A3';

  function toText(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    if (typeof v === 'boolean') return v ? '是' : '否';
    if (Array.isArray(v)) return v.map(toText).filter(Boolean).join(' ');
    if (typeof v === 'object') {
      if (v.text !== undefined) return toText(v.text);
      if (v.title !== undefined) return toText(v.title);
      if (v.label !== undefined) return toText(v.label);
      if (v.name !== undefined) return toText(v.name);
      return '';
    }
    return '';
  }

  function cleanStr(v) {
    return toText(v).replace(/\s+/g, ' ').trim();
  }

  function hexColor(c, fallback) {
    const s = String(c === null || c === undefined ? '' : c).replace(/#/g, '').trim().toUpperCase();
    return /^[0-9A-F]{6}$/.test(s) ? s : fallback;
  }

  function charUnits(ch) {
    const cp = ch.codePointAt(0);
    if (cp === 32 || cp === 9) return 0.45;
    if (cp >= 0x2E80) return 1;
    if (cp >= 0x3000 && cp <= 0x303F) return 1;
    if (cp >= 0xFF00 && cp <= 0xFFEF) return 1;
    if (cp === 0x2026) return 1;
    if (cp >= 0x2000 && cp <= 0x206F) return 0.62;
    if (cp >= 48 && cp <= 57) return 0.56;
    if (cp >= 65 && cp <= 90) return 0.62;
    if (cp >= 97 && cp <= 122) return 0.54;
    return 0.55;
  }

  function visualUnits(str) {
    let sum = 0;
    for (const ch of String(str || '')) sum += charUnits(ch);
    return sum;
  }

  function countLines(str, widthIn, fontSize) {
    const cap = Math.max(1, ((Math.max(0.2, widthIn) - 0.03) * 72) / (fontSize * 1.12));
    const paras = String(str || '').split('\n');
    let lines = 0;
    for (const p of paras) {
      if (!p.length) { lines += 1; continue; }
      let cur = 0;
      let ln = 1;
      for (const ch of p) {
        const u = charUnits(ch);
        if (cur > 0 && cur + u > cap) { ln += 1; cur = u; } else { cur += u; }
      }
      lines += ln;
    }
    return Math.max(1, lines);
  }

  function fitText(raw, widthIn, maxLines, fontSize, maxChars) {
    const s = cleanStr(raw);
    if (!s) return '';
    const maxL = Math.max(1, maxLines || 1);
    const limitChars = maxChars && maxChars > 0 ? maxChars : Infinity;
    const ok = (str) => str.length <= limitChars && countLines(str, widthIn, fontSize) <= maxL;
    if (ok(s)) return s;
    // 时间区间 / 纯时间 / 百分比等关键短数据绝不截断，原样返回（避免出现 19:00–19:…）
    if (/^\d{1,2}:\d{2}(\s*[–\-~—至]\s*\d{1,2}:\d{2})?$/.test(s.trim())) return s;
    // 永不使用省略号截断：优先按标点分句保留完整分句，再按词组边界裁剪为完整短语
    const cap = Math.min(s.length, Number.isFinite(limitChars) ? limitChars : s.length);
    const puncts = ['。', '；', ';', '，', ',', '、', '：', ':'];
    let best = '';
    for (let i = 1; i <= Math.min(s.length, cap); i += 1) {
      const ch = s.charAt(i - 1);
      if (puncts.indexOf(ch) !== -1) {
        const cand = s.slice(0, i).replace(/[，,、；;：:]\s*$/, '');
        if (cand && cand.length <= cap && countLines(cand, widthIn, fontSize) <= maxL) best = cand;
      }
    }
    if (best) return best;
    // 找能放下的最长完整前缀（不用省略号，去掉结尾残缺连接词）
    let lo = 1;
    let hi = Math.min(s.length, cap);
    let found = '';
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const cand = s.slice(0, mid).replace(/\s+$/, '');
      if (cand && countLines(cand, widthIn, fontSize) <= maxL) { found = cand; lo = mid + 1; } else { hi = mid - 1; }
    }
    if (found) {
      // 若切在未闭合书名号/引号内，回退到上一对完整闭合的标点边界
      const openBook = (found.match(/《/g) || []).length, closeBook = (found.match(/》/g) || []).length;
      if (openBook > closeBook) {
        const lastClose = found.lastIndexOf('》');
        found = lastClose >= 0 ? found.slice(0, lastClose + 1) : found.slice(0, found.lastIndexOf('《'));
      }
      let guard = 0;
      while (guard++ < 4) {
        const prev = found;
        found = found
          .replace(/[（(【\[]?[^）)】\]]*$/, '')
          .replace(/\d{1,2}:\d{2}\s*[–\-~—至]?\s*$/, '')
          .replace(/\d{1,2}\s*[–\-~—→]+$/, '')
          .replace(/[，,、；;：:·+＋→\-–—>\/\s]+$/, '')
          .replace(/[的和与及或在为以将把由对向从按使让并且而但]+$/, '')
          .trim();
        if (found === prev) break;
      }
      if (found.length >= 4) return found;
    }
    return Array.from(s).slice(0, Math.max(1, cap)).join('');
  }

  function oneLine(raw, widthIn, fontSize, maxChars) {
    return fitText(raw, widthIn, 1, fontSize, maxChars);
  }

  function txtOpts(fontSize, color, extra) {
    return Object.assign({
      fontFace: FONT,
      fontSize: fontSize,
      color: hexColor(color, INK),
      margin: 0,
      valign: 'top',
    }, extra || {});
  }

  function addText(slide, text, x, y, w, h, fontSize, color, extra) {
    const t = toText(text);
    if (!t) return;
    slide.addText(t, txtOpts(fontSize, color, Object.assign({ x: x, y: y, w: w, h: h }, extra || {})));
  }

  function addRect(slide, x, y, w, h, fill, lineColor, lineWidth, rounded) {
    const f = hexColor(fill, 'FFFFFF');
    slide.addShape(rounded ? 'roundRect' : 'rect', {
      x: x, y: y, w: w, h: h,
      fill: { color: f },
      line: lineColor
        ? { color: hexColor(lineColor, BORDER), width: lineWidth === undefined ? 1 : lineWidth }
        : { color: f, width: 0 },
      rectRadius: rounded ? 0.07 : 0,
    });
  }

  function addCard(slide, x, y, w, h, fill, lineColor) {
    addRect(slide, x, y, w, h, fill || 'FFFFFF', lineColor || BORDER, 1, true);
  }

  function addLine(slide, x, y, w, color, width) {
    slide.addShape('line', {
      x: x, y: y, w: w, h: 0,
      line: { color: hexColor(color, BORDER), width: width || 1 },
    });
  }

  function basename(p) {
    const s = String(p || '').replace(/\\/g, '/');
    const i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }

  function stripExt(s) {
    return String(s || '').replace(/\.[a-zA-Z0-9]+$/, '');
  }

  function normalizeBullets(raw) {
    if (!Array.isArray(raw)) {
      const single = cleanStr(raw);
      return single ? [single] : [];
    }
    const out = [];
    for (const item of raw) {
      if (item === null || item === undefined) continue;
      if (typeof item === 'object' && !Array.isArray(item)) {
        const title = cleanStr(item.title || item.label || item.heading || '');
        const body = cleanStr(item.text || item.desc || item.description || item.content || '');
        if (title && body) out.push(title + '：' + body);
        else out.push(title || body);
      } else {
        out.push(cleanStr(item));
      }
    }
    return out.filter(Boolean);
  }

  function normalizeKpis(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      let value = '';
      let label = '';
      if (Array.isArray(item)) {
        value = cleanStr(item[0]);
        label = cleanStr(item[1]);
      } else if (item && typeof item === 'object') {
        value = cleanStr(item.value !== undefined ? item.value : (item.num !== undefined ? item.num : (item.number !== undefined ? item.number : (item.v !== undefined ? item.v : item.text))));
        label = cleanStr(item.label || item.name || item.title || item.k || '');
      } else {
        const s = cleanStr(item);
        const m = s.match(/^(.+?)\s*(?:\/|｜|\||：|:)\s*(.+)$/);
        if (m) { value = cleanStr(m[1]); label = cleanStr(m[2]); }
        else {
          const parts = s.split(/\s+/);
          if (parts.length >= 2) { value = parts[0]; label = parts.slice(1).join(' '); }
          else value = s;
        }
      }
      if (value) out.push({ value: value, label: label || '' });
    }
    return out;
  }

  function getImageRef(slide) {
    const candidates = [
      slide.image, slide.imageRel, slide.imagePath, slide.img, slide.visual,
      slide.visualRel, slide.visualPath, slide.coverImage,
    ];
    if (Array.isArray(slide.images) && slide.images.length) candidates.unshift(slide.images[0]);
    for (const c of candidates) {
      if (!c) continue;
      if (typeof c === 'string') {
        if (c.startsWith('data:image/')) return { rel: '', dataUri: c };
        return { rel: c, dataUri: '' };
      }
      if (typeof c === 'object') {
        let rel = toText(c.rel || c.path || c.src || c.url || c.key || '');
        if (!rel && c.id) rel = 'assets/visuals/' + toText(c.id) + '.png';
        const dataUri = toText(c.dataUri || c.data || c.base64 || '');
        if (rel || dataUri) return { rel: rel, dataUri: dataUri };
      }
    }
    return null;
  }

  function getVisualNote(slide) {
    const img = slide.image && typeof slide.image === 'object' ? slide.image : {};
    return cleanStr(slide.visualNote || slide.imageCaption || slide.caption || img.caption || img.note || '');
  }

  function lookupBase64(imagesBase64, rel) {
    if (!imagesBase64 || typeof imagesBase64 !== 'object') return null;
    if (!rel) return null;
    const keys = Object.keys(imagesBase64);
    const norm = String(rel).replace(/^\.\//, '');
    const direct = [rel, norm, './' + norm];
    for (const k of direct) {
      if (imagesBase64[k]) return imagesBase64[k];
    }
    const base = basename(rel);
    const stem = stripExt(base);
    for (const k of keys) {
      const kb = basename(k);
      if (kb === base || stripExt(kb) === stem) {
        if (imagesBase64[k]) return imagesBase64[k];
      }
    }
    return null;
  }

  function isNodeEnv() {
    return typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof require === 'function';
  }

  function resolveImageData(imageRef, ctx) {
    if (!imageRef) return null;
    if (imageRef.dataUri && /^data:image\//.test(imageRef.dataUri)) {
      return { data: imageRef.dataUri };
    }
    const rel = imageRef.rel || '';
    let raw = lookupBase64(ctx.imagesBase64, rel);
    if (raw && typeof raw === 'object' && raw.data) raw = raw.data;
    if (typeof raw === 'string' && raw) {
      if (raw.startsWith('data:image/')) return { data: raw };
      if (/^[A-Za-z0-9+/=\s]+$/.test(raw) && raw.length > 64) {
        return { data: 'data:image/png;base64,' + raw.replace(/\s+/g, '') };
      }
    }
    if (isNodeEnv()) {
      try {
        const fs = require('fs');
        const path = require('path');
        const rels = [];
        if (rel) {
          rels.push(rel);
          if (!/\.(png|jpe?g|gif|webp)$/i.test(rel)) rels.push('assets/visuals/' + stripExt(basename(rel)) + '.png');
        }
        for (const r of rels) {
          const p = ctx.options && typeof ctx.options.resolveImagePath === 'function'
            ? ctx.options.resolveImagePath(r)
            : path.join(__dirname, '..', r);
          if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
            const buf = fs.readFileSync(p);
            const ext = path.extname(p).toLowerCase();
            const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
            return { data: 'data:' + mime + ';base64,' + buf.toString('base64') };
          }
        }
      } catch (e) { /* fall through */ }
    }
    if (rel && !(ctx.options && ctx.options.nodeOnly)) {
      if (!isNodeEnv()) return { path: rel };
    }
    return null;
  }

  function getImageNaturalSize(rel, ctx) {
    const sizes = (ctx.options && ctx.options.imageSizes) || {};
    const base = basename(rel || '');
    const stem = stripExt(base);
    const keys = Object.keys(sizes);
    for (const k of [rel, './' + String(rel || '').replace(/^\.\//, ''), base].concat(keys)) {
      if (!k || !sizes[k]) continue;
      const kb = basename(k);
      if (k === rel || kb === base || stripExt(kb) === stem) {
        const w = Number(sizes[k].w || sizes[k].width);
        const h = Number(sizes[k].h || sizes[k].height);
        if (w > 0 && h > 0) return { w: w, h: h };
      }
    }
    return { w: DEFAULT_IMG_W, h: DEFAULT_IMG_H };
  }

  // Draw a white rounded frame + 16:9-contain image (or placeholder card if unavailable).
  function drawImageCard(slide, imageRef, boxX, boxY, boxW, boxH, ctx, pad) {
    const p = pad === undefined ? 0.08 : pad;
    const ns = getImageNaturalSize(imageRef && imageRef.rel, ctx);
    const aspect = ns.w / ns.h;
    let w = boxW;
    let h = w / aspect;
    if (h > boxH) { h = boxH; w = h * aspect; }
    const x = boxX + (boxW - w) / 2;
    const y = boxY + (boxH - h) / 2;
    const fx = x - p;
    const fy = y - p;
    const fw = w + 2 * p;
    const fh = h + 2 * p;
    addCard(slide, fx, fy, fw, fh, 'FFFFFF', BORDER);
    const resolved = resolveImageData(imageRef, ctx);
    if (resolved && resolved.data) {
      slide.addImage({ data: resolved.data, x: x, y: y, w: w, h: h });
    } else if (resolved && resolved.path) {
      slide.addImage({ path: resolved.path, x: x, y: y, w: w, h: h });
    } else {
      addRect(slide, x, y, w, h, 'F1F5F9', BORDER, 1, false);
      addText(slide, 'AI 概念效果图', x + 0.2, y + h / 2 - 0.32, w - 0.4, 0.36, 16, MUTED, { align: 'center', bold: true });
      addText(slide, '视觉画面示意 · 非实景照片', x + 0.2, y + h / 2 + 0.10, w - 0.4, 0.30, 11, MUTED, { align: 'center' });
    }
    return { x: x, y: y, w: w, h: h, bottom: fy + fh, right: fx + fw };
  }

  function addCommonSkeleton(slide, ctx, index, total) {
    const s = ctx.cur;
    const pal = ctx.palette;
    slide.background = { color: BG };

    addRect(slide, 0.45, 0.42, 0.08, 0.78, pal.primary, null, 0, true);

    const section = cleanStr(s.section);
    if (section) {
      addText(slide, oneLine(section, 9, 11, 48), 0.65, 0.30, 9, 0.28, 11, pal.primary, { bold: true });
    }

    const titleRaw = cleanStr(s.title) || cleanStr(s.subtitle) || '方案要点';
    const titleFs = titleRaw.length > 20 ? 21 : 24;
    addText(slide, oneLine(titleRaw, 11.9, titleFs, 60), 0.65, 0.56, 11.9, 0.52, titleFs, INK, { bold: true });

    const subRaw = cleanStr(s.subtitle);
    if (subRaw) {
      addText(slide, oneLine(subRaw, 12.0, 11.5, 90), 0.65, 1.10, 12.0, 0.30, 11.5, MUTED);
    }

    addLine(slide, 0.45, 1.45, 12.43, BORDER, 1);
    addFooter(slide, ctx, index, total, false);
  }

  function addFooter(slide, ctx, index, total, dark) {
    const c = dark ? '94A3B8' : MUTED;
    if (!dark) addLine(slide, 0.45, 7.02, 12.43, BORDER, 1);
    const y = dark ? 6.58 : FOOTER_Y;
    addText(slide, '创策工场 · 活动营销 AI 提案流水线', 0.45, y, 8, 0.25, 9.5, c);
    const pageStr = String(index).padStart(2, '0') + ' / ' + total;
    addText(slide, pageStr, 11.5, y, 1.38, 0.25, 9.5, c, { align: 'right' });
  }

  function renderCover(slide, ctx, index, total) {
    const s = ctx.cur;
    const p = ctx.proposal;
    const pal = ctx.palette;
    slide.background = { color: '111536' };

    addRect(slide, 0.7, 0.68, 1.15, 0.05, pal.accent, null, 0, false);
    const tag = oneLine(s.section || '年度品牌活动全案提案', 5.5, 14, 26);
    addText(slide, tag || '年度品牌活动全案提案', 0.7, 1.0, 5.5, 0.35, 14, pal.accent, { bold: true });

    const titleRaw = cleanStr(s.title) || '年度品牌活动全案提案';
    addText(slide, fitText(titleRaw, 5.5, 2, 34, 44), 0.7, 1.45, 5.5, 1.8, 34, 'FFFFFF', { bold: true });

    const subRaw = cleanStr(s.subtitle) || cleanStr(p.concept) || '以创意驱动增长，用体验连接人心';
    addText(slide, fitText(subRaw, 5.5, 2, 16, 52), 0.7, 3.4, 5.5, 1.0, 16, 'C7D2FE');

    const bullets = normalizeBullets(s.bullets).slice(0, 3);
    bullets.forEach((b, i) => {
      const by = 4.5 + i * 0.58;
      addRect(slide, 0.7, by + 0.11, 0.07, 0.22, pal.accent, null, 0, false);
      const t = fitText(b, 5.28, 2, 13, 60);
      if (t !== b) ctx.otherNotes.push('封面要点完整原文：' + b);
      addText(slide, t, 0.86, by, 5.34, 0.52, 13, 'E2E8F0');
    });

    const imgRef = getImageRef(s) || { rel: 'assets/visuals/kv-main.png' };
    drawImageCard(slide, imgRef, 6.5, 1.1, 6.3, 6.3 * 9 / 16, ctx, 0.08);

    let kpis = normalizeKpis(s.kpis);
    const brief = p.brief || {};
    const people = brief.peopleTotal !== undefined && brief.peopleTotal !== '' ? brief.peopleTotal : 2000;
    const budget = brief.budgetTotalWan !== undefined && brief.budgetTotalWan !== '' ? brief.budgetTotalWan : 2000;
    const defaults = [
      { value: '创意主题', label: '流水线全案' },
      { value: String(people) + ' 人', label: '活动规模' },
      { value: String(budget) + ' 万', label: '预算规模' },
    ];
    while (kpis.length < 3) kpis.push(defaults[kpis.length]);
    kpis = kpis.slice(0, 3);

    const cardW = 2.0;
    const gap = 0.15;
    kpis.forEach((k, i) => {
      const cx = 6.5 + i * (cardW + gap);
      addCard(slide, cx, 4.85, cardW, 1.50, '1B2252', '343C78');
      addRect(slide, cx + 0.16, 4.85, cardW - 0.32, 0.05, i === 1 ? pal.accent : pal.secondary, null, 0, false);
      const vFit = oneLine(k.value, cardW - 0.24, 20, 12);
      if (vFit !== k.value) ctx.otherNotes.push('封面指标完整值：' + k.value + ' ' + k.label);
      addText(slide, vFit, cx + 0.12, 5.14, cardW - 0.24, 0.44, 20, 'FFFFFF', { bold: true, align: 'center' });
      addText(slide, oneLine(k.label, cardW - 0.24, 10.5, 14), cx + 0.12, 5.72, cardW - 0.24, 0.32, 10.5, 'C7D2FE', { align: 'center' });
    });

    addText(slide, 'AI 概念效果图 · 非实景照片 ｜ 创策工场出品', 0.7, 6.58, 8.5, 0.25, 9.5, '94A3B8');
    addText(slide, String(index).padStart(2, '0') + ' / ' + total, 11.5, 6.58, 1.38, 0.25, 9.5, '94A3B8', { align: 'right' });
    addFooterLineOnlyOnCover(slide);
  }

  function addFooterLineOnlyOnCover(slide) {
    addLine(slide, 0.45, 7.02, 12.43, '2A3368', 1);
  }

  function renderToc(slide, ctx) {
    const s = ctx.cur;
    const pal = ctx.palette;
    let items = normalizeBullets(s.bullets);
    if (Array.isArray(s.items) && s.items.length) items = normalizeBullets(s.items);
    if (!items.length) {
      items = ['策略洞察与目标', '创意主题与概念', '空间规划与动线', '流程与环节设计', '传播与话题营销', '嘉宾与内容矩阵', '预算分配与招商', '执行保障与风控'];
    }
    items = items.slice(0, 8);
    const cardW = 5.95;
    const cardH = 1.08;
    const gapX = 0.53;
    const gapY = 0.22;
    items.forEach((raw, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 0.45 + col * (cardW + gapX);
      const y = 1.75 + row * (cardH + gapY);
      addCard(slide, x, y, cardW, cardH, 'FFFFFF', BORDER);
      const color = i % 2 === 0 ? pal.primary : pal.secondary;
      addRect(slide, x + 0.03, y + 0.03, 0.85, cardH - 0.06, color, null, 0, true);
      const numStr = String(i + 1).padStart(2, '0');
      addText(slide, numStr, x, y + 0.35, 0.85, 0.40, 24, 'FFFFFF', { bold: true, align: 'center' });

      let title = raw;
      let desc = '';
      const m = raw.match(/^([^：:]{1,24})[：:]\s*(.+)$/);
      if (m) { title = m[1].trim(); desc = m[2].trim(); }
      const tx = x + 1.02;
      const tw = cardW - 1.18;
      if (desc) {
        const ft = oneLine(title, tw, 15, 22);
        const fd = oneLine(desc, tw, 11, 32);
        if (ft !== title) ctx.otherNotes.push('目录条目完整标题：' + title);
        if (fd !== desc) ctx.otherNotes.push('目录条目「' + title + '」完整说明：' + desc);
        addText(slide, ft, tx, y + 0.17, tw, 0.34, 15, INK, { bold: true });
        addText(slide, fd, tx, y + 0.59, tw, 0.30, 11, MUTED);
      } else {
        addText(slide, fitText(title, tw, 2, 15, 40), tx, y + 0.18, tw, 0.74, 15, INK, { bold: true });
      }
    });
  }

  // Conservative line budget inside a box of height boxH starting at its top edge.
  function linesForHeight(boxH, fs) {
    const pitch = 1.45 * fs / 72;
    const firstBottom = 1.50 * fs / 72;
    const usable = boxH - 0.08;
    const k = Math.floor((usable - firstBottom) / pitch) + 1;
    return Math.max(1, k);
  }

  function renderKpiStrip(slide, ctx, kpis) {
    const pal = ctx.palette;
    const list = kpis.slice(0, 4);
    const n = Math.max(1, list.length);
    const gap = 0.3;
    const cardW = (12.43 - gap * (n - 1)) / n;
    const y = 1.62;
    const h = 1.23;
    for (let i = 0; i < n; i += 1) {
      const k = list[i] || { value: '—', label: '' };
      const x = 0.45 + i * (cardW + gap);
      addCard(slide, x, y, cardW, h, 'FFFFFF', BORDER);
      addRect(slide, x + 0.14, y, cardW - 0.28, 0.06, i % 2 === 0 ? pal.primary : pal.secondary, null, 0, false);
      const vfs = k.value.length > 9 ? 22 : (k.value.length > 6 ? 25 : 27);
      const vf = oneLine(k.value, cardW - 0.3, vfs, 18);
      if (vf !== k.value) ctx.otherNotes.push('指标完整值：' + k.value);
      addText(slide, vf, x + 0.15, y + 0.22, cardW - 0.3, 0.50, vfs, pal.primary, { bold: true, align: 'center' });
      const lf = fitText(k.label || '核心指标', cardW - 0.3, 2, 11.5, 36);
      if (lf !== (k.label || '核心指标')) ctx.otherNotes.push('指标「' + k.value + '」完整说明：' + k.label);
      addText(slide, lf, x + 0.15, y + 0.80, cardW - 0.3, 0.38, 11.5, MUTED, { align: 'center' });
    }
  }

  function normalizeTable(s) {
    const raw = s.table;
    let headers = [];
    let rows = [];
    let caption = '';
    if (Array.isArray(raw)) {
      if (raw.length && Array.isArray(raw[0])) {
        headers = raw[0];
        rows = raw.slice(1);
      } else if (raw.length && typeof raw[0] === 'object' && raw[0] !== null) {
        headers = Object.keys(raw[0]);
        rows = raw.map((r) => headers.map((h) => r[h]));
      }
    } else if (raw && typeof raw === 'object') {
      headers = raw.headers || raw.columns || raw.head || [];
      rows = raw.rows || raw.data || raw.body || [];
      caption = cleanStr(raw.caption || raw.title || '');
    }
    if (!Array.isArray(headers)) headers = [];
    headers = headers.map(cleanStr);
    if (!headers.length && Array.isArray(rows) && rows.length) {
      const first = rows[0];
      const n = Array.isArray(first) ? first.length : (first && typeof first === 'object' ? Object.keys(first).length : 1);
      for (let i = 0; i < n; i += 1) headers.push('列 ' + (i + 1));
    }
    if (!headers.length) headers = ['项目', '说明'];
    if (headers.length > 6) headers = headers.slice(0, 6);
    const ncols = headers.length;

    let normRows = (Array.isArray(rows) ? rows : []).map((r) => {
      if (Array.isArray(r)) {
        const arr = r.slice(0, ncols).map(cleanStr);
        while (arr.length < ncols) arr.push('');
        return arr;
      }
      if (r && typeof r === 'object') {
        const keys = Object.keys(r);
        return headers.map((h, i) => cleanStr(r[h] !== undefined ? r[h] : r[keys[i]]));
      }
      const arr = [cleanStr(r)];
      while (arr.length < ncols) arr.push('');
      return arr;
    });
    if (!normRows.length) normRows = [['—'].concat(new Array(ncols - 1).fill(''))];
    return { headers: headers, rows: normRows, caption: caption, ncols: ncols };
  }

  function renderTableInto(slide, ctx, regionY, regionBottom, withBullets) {
    const s = ctx.cur;
    const pal = ctx.palette;
    const tb = normalizeTable(s);
    const headers = tb.headers;
    const ncols = tb.ncols;

    const notesLines = [];
    let bullets = normalizeBullets(s.bullets);
    let tableY = regionY;
    if (withBullets && bullets.length) {
      const pills = bullets.slice(0, 3);
      const nP = pills.length;
      const gap = 0.2;
      const pw = (12.43 - gap * (nP - 1)) / nP;
      pills.forEach((b, i) => {
        const px = 0.45 + i * (pw + gap);
        addCard(slide, px, regionY - 0.04, pw, 0.70, SOFT_INDIGO, 'C7D2FE');
        const fit = fitText(b, pw - 0.3, 2, 11, 80);
        if (fit !== b) ctx.otherNotes.push('表格页提示完整原文：' + b);
        addText(slide, fit, px + 0.15, regionY + 0.05, pw - 0.3, 0.52, 11, DEEP_INDIGO, { bold: true });
      });
      tableY = regionY + 0.80;
    }
    const H = Math.max(1.6, regionBottom - tableY);

    const allRows = tb.rows;
    let dataRows = allRows.slice(0, 8);
    if (allRows.length > 8) {
      notesLines.push('【完整数据表（共 ' + allRows.length + ' 行，幻灯片展示前 8 行）】');
      notesLines.push(headers.join(' ｜ '));
      allRows.slice(8).forEach((r) => notesLines.push(r.join(' ｜ ')));
    }

    const weights = [];
    for (let c = 0; c < ncols; c += 1) {
      let maxU = visualUnits(headers[c]);
      let isTimeCol = /时间|时段|时刻/.test(headers[c]);
      dataRows.forEach((r) => {
        const cell = r[c] || '';
        maxU = Math.max(maxU, visualUnits(cell));
        if (/^\d{1,2}:\d{2}/.test(String(cell).trim())) isTimeCol = true;
      });
      const minW = isTimeCol ? 15 : 6;
      // 平方根压缩：避免长文本列把短列挤到无法换行
      weights.push(Math.min(22, Math.max(minW, Math.pow(maxU, 0.72) * 1.9)));
    }
    const totalW = weights.reduce((a, b) => a + b, 0);
    const totalUnitsW = 12430; // 12.43 in expressed in thousandths of an inch
    const colUnits = weights.map((w) => Math.round(w * totalUnitsW / totalW));
    const sumFirst = colUnits.slice(0, ncols - 1).reduce((a, b) => a + b, 0);
    colUnits[ncols - 1] = Math.max(200, totalUnitsW - sumFirst);
    if (ncols > 1) {
      // ensure exact sum even if last col was clamped
      colUnits[ncols - 1] = totalUnitsW - colUnits.slice(0, ncols - 1).reduce((a, b) => a + b, 0);
    }
    const colW = colUnits.map((u) => u / 1000);

    const nr = dataRows.length;
    let fs = nr <= 4 ? 12 : (nr === 5 ? 11.5 : (nr === 6 ? 11 : 10));
    const headFs = Math.min(12, fs);

    const headRowH = 0.44;
    let availForRows = H - headRowH;
    // Keep a minimum row height so up to 2 lines never stretch the row in LibreOffice.
    if (availForRows < nr * 0.48) {
      // extremely tight: shrink font slightly before allowing overflow
      fs = Math.min(fs, 10);
    }
    const baseRowH = availForRows / nr;
    let maxCellLines = Math.max(1, linesForHeight(baseRowH, fs));
    if (maxCellLines > 3) maxCellLines = 3;

    const headerCells = headers.map((h, c) => {
      const hf = oneLine(h, Math.max(0.5, colW[c] - 0.12), headFs);
      if (hf !== h) notesLines.push('表头第 ' + (c + 1) + ' 列完整标题：' + h);
      return {
        text: hf,
        options: {
          fill: { color: pal.primary },
          color: 'FFFFFF',
          bold: true,
          fontSize: headFs,
          fontFace: FONT,
          align: 'center',
          valign: 'middle',
          margin: 0.04,
        },
      };
    });

    const bodyRows = dataRows.map((row, ri) => {
      return row.map((cellRaw, ci) => {
        const cw = Math.max(0.5, colW[ci] - 0.12);
        const text = cleanStr(cellRaw);
        let maxChars = 0;
        const fit = fitText(text, cw, maxCellLines, fs, maxChars);
        if (fit !== text) {
          notesLines.push('第 ' + (ri + 1) + ' 行「' + headers[ci] + '」完整内容：' + text);
        }
        return {
          text: fit || ' ',
          options: {
            fill: { color: ri % 2 === 0 ? 'FFFFFF' : 'F8FAFC' },
            color: INK,
            bold: false,
            fontSize: fs,
            fontFace: FONT,
            align: ci === 0 && ncols > 1 ? 'left' : 'center',
            valign: 'middle',
            margin: 0.04,
          },
        };
      });
    });

    const baseRound = Math.floor((availForRows / nr) * 1000) / 1000;
    const rowH = [headRowH];
    let acc = 0;
    for (let i = 0; i < nr; i += 1) {
      if (i === nr - 1) {
        rowH.push(Number((availForRows - acc).toFixed(4)));
      } else {
        rowH.push(baseRound);
        acc += baseRound;
      }
    }

    slide.addTable([headerCells].concat(bodyRows), {
      x: 0.45,
      y: tableY,
      w: 12.43,
      colW: colW,
      rowH: rowH,
      autoPage: false,
      border: { pt: 0.5, color: BORDER },
      valign: 'middle',
      margin: 0.04,
      fontFace: FONT,
      fontSize: fs,
      color: INK,
    });

    if (tb.caption) {
      // caption is placed in notes when table fills the body region
      notesLines.push('表格说明：' + tb.caption);
    }
    ctx.tableNotes = notesLines;
  }

  function renderVisualFull(slide, ctx) {
    const s = ctx.cur;
    const pal = ctx.palette;
    const imgRef = getImageRef(s);
    const bullets = normalizeBullets(s.bullets).slice(0, 5);
    const rawBullets = normalizeBullets(s.bullets);
    if (rawBullets.length > 5) {
      ctx.otherNotes.push('其余要点：' + rawBullets.slice(5).join('；'));
    }
    const note = getVisualNote(s);

    if (bullets.length) {
      const imgBoxY = 1.66;
      const imgH = 4.8375;
      drawImageCard(slide, imgRef, 0.45, imgBoxY, 8.6, imgH, ctx, 0.06);
      addText(slide, 'AI 概念效果图 · 非实景照片', 0.5, 6.62, 5.5, 0.24, 9.5, MUTED);

      const rx = 9.25;
      const rw = 3.63;
      const yStart = 1.65;
      const yEnd = note ? 5.86 : 6.76;
      const n = bullets.length;
      const gap = 0.12;
      const cardH = Math.max(0.62, Math.min(0.92, (yEnd - yStart - gap * (n - 1)) / n));
      bullets.forEach((b, i) => {
        const cy = yStart + i * (cardH + gap);
        addCard(slide, rx, cy, rw, cardH, 'FFFFFF', BORDER);
        addRect(slide, rx, cy + 0.08, 0.06, Math.max(0.1, cardH - 0.16), i % 2 === 0 ? pal.primary : pal.secondary, null, 0, false);
        const fs = b.length > 32 ? 11 : 11.5;
        const maxL = linesForHeight(cardH - 0.14, fs);
        const fit = fitText(b, rw - 0.34, maxL, fs, 120);
        if (fit !== b) ctx.otherNotes.push('视觉页要点完整原文：' + b);
        addText(slide, fit, rx + 0.18, cy + 0.07, rw - 0.32, cardH - 0.14, fs, INK, { valign: 'middle' });
      });

      if (note) {
        const ny = 5.98;
        addCard(slide, rx, ny, rw, 0.84, SOFT_INDIGO, 'C7D2FE');
        const fit = fitText(note, rw - 0.28, linesForHeight(0.66, 10), 10, 100);
        if (fit !== note) ctx.otherNotes.push('图注完整原文：' + note);
        addText(slide, fit, rx + 0.14, ny + 0.09, rw - 0.28, 0.68, 10, DEEP_INDIGO);
      }
    } else {
      // centered 16:9 large image
      const w = 8.96;
      const h = w * 9 / 16; // 5.04
      const x = (SLIDE_W - w) / 2;
      drawImageCard(slide, imgRef, x, 1.60, w, h, ctx, 0.04);
      const cap = note ? (oneLine(note, 9.4, 10, 52) + ' ｜ AI 概念效果图 · 非实景照片') : 'AI 概念效果图 · 非实景照片';
      if (note) ctx.otherNotes.push('图注完整原文：' + note);
      addText(slide, cap, 1.2, 6.70, 10.93, 0.25, 10, MUTED, { align: 'center' });
    }
  }

  function renderVisualSplit(slide, ctx) {
    const s = ctx.cur;
    const pal = ctx.palette;
    const imgRef = getImageRef(s);
    const rawBullets = normalizeBullets(s.bullets);
    const bullets = rawBullets.slice(0, 6);
    if (rawBullets.length > 6) ctx.otherNotes.push('其余要点：' + rawBullets.slice(6).join('；'));
    const note = getVisualNote(s);

    if (bullets.length) {
      const n = bullets.length;
      const cardH = Math.min(0.86, (4.95 - 0.12 * (n - 1)) / n);
      bullets.forEach((b, i) => {
        const cy = 1.65 + i * (cardH + 0.12);
        addCard(slide, 0.45, cy, 5.7, cardH, 'FFFFFF', BORDER);
        addRect(slide, 0.45, cy + 0.06, 0.06, Math.max(0.1, cardH - 0.12), i % 2 === 0 ? pal.primary : pal.secondary, null, 0, false);
        const fs = b.length > 45 ? 11 : (b.length > 28 ? 11.5 : 12);
        const maxL = Math.min(3, linesForHeight(cardH - 0.14, fs));
        const fit = fitText(b, 5.38, maxL, fs, 110);
        if (fit !== b) ctx.otherNotes.push('视觉分栏要点完整原文：' + b);
        addText(slide, fit, 0.65, cy + 0.07, 5.38, cardH - 0.14, fs, INK, { valign: 'middle' });
      });
    } else {
      addCard(slide, 0.45, 1.65, 5.7, 2.2, 'FFFFFF', BORDER);
      addRect(slide, 0.45, 1.8, 0.06, 1.9, pal.primary, null, 0, false);
      const summary = cleanStr(s.subtitle || s.concept || note || '核心视觉概念呈现');
      addText(slide, fitText(summary, 5.3, linesForHeight(1.8, 13), 13, 120), 0.7, 1.95, 5.25, 1.7, 13, INK, { bold: true });
    }

    drawImageCard(slide, imgRef, 6.4, 1.75, 6.4, 3.6, ctx, 0.08);

    const ny = 5.52;
    addCard(slide, 6.4, ny, 6.48, 1.28, SOFT_INDIGO, 'C7D2FE');
    addText(slide, '画面说明', 6.6, ny + 0.11, 3.0, 0.26, 11, DEEP_INDIGO, { bold: true });
    const noteBody = note ? (note + '（AI 概念效果图 · 非实景照片）') : 'AI 概念效果图 · 非实景照片';
    const fit = fitText(noteBody, 6.1, linesForHeight(0.68, 10.5), 10.5, 130);
    if (fit !== noteBody) ctx.otherNotes.push('画面说明完整原文：' + noteBody);
    addText(slide, fit, 6.6, ny + 0.44, 6.08, 0.72, 10.5, DEEP_INDIGO);
  }

  function renderCards(slide, ctx) {
    const s = ctx.cur;
    const pal = ctx.palette;
    const rawBullets = normalizeBullets(s.bullets);
    const bullets = rawBullets.slice(0, 6);
    if (rawBullets.length > 6) {
      ctx.otherNotes.push('其余要点：' + rawBullets.slice(6).join('；'));
    }

    if (bullets.length) {
      const n = bullets.length;
      const colW = 6.04;
      const colX = [0.45, 6.84];
      if (n <= 4) {
        const rows = Math.ceil(n / 2);
        const gapY = 0.24;
        const cardH = Math.min(2.2, (5.18 - gapY * (rows - 1)) / rows);
        bullets.forEach((b, i) => {
          const cx = colX[i % 2];
          const cy = 1.62 + Math.floor(i / 2) * (cardH + gapY);
          addCard(slide, cx, cy, colW, cardH, 'FFFFFF', BORDER);
          const chipColor = i % 2 === 0 ? pal.primary : pal.secondary;
          addRect(slide, cx + 0.22, cy + 0.22, 0.44, 0.34, chipColor, null, 0, true);
          addText(slide, String(i + 1).padStart(2, '0'), cx + 0.22, cy + 0.22, 0.44, 0.34, 12.5, 'FFFFFF', { bold: true, align: 'center', valign: 'middle' });

          const m = b.match(/^([^：:]{1,22})[：:]\s*(.+)$/);
          const tx = cx + 0.80;
          const tw = colW - 1.04; // 5.00 in
          if (m) {
            const title = m[1].trim();
            const desc = m[2].trim();
            const tf = oneLine(title, tw, 14, 30);
            if (tf !== title) ctx.otherNotes.push('卡片标题完整原文：' + title);
            addText(slide, tf, tx, cy + 0.20, tw, 0.36, 14, INK, { bold: true });
            const dfs = desc.length > 48 ? 11.5 : 12.5;
            const descBoxH = cardH - 0.82;
            const df = fitText(desc, tw, linesForHeight(descBoxH, dfs), dfs, 110);
            if (df !== desc) ctx.otherNotes.push('卡片「' + title + '」完整内容：' + desc);
            addText(slide, df, tx, cy + 0.64, tw, descBoxH, dfs, '334155');
          } else {
            const fs = b.length > 38 ? 12 : (b.length > 22 ? 12.5 : 14);
            const maxL = linesForHeight(cardH - 0.32, fs);
            const fit = fitText(b, tw + 0.06, maxL, fs, 95);
            if (fit !== b) ctx.otherNotes.push('卡片要点完整原文：' + b);
            addText(slide, fit, tx, cy + 0.16, tw + 0.06, cardH - 0.32, fs, b.length > 38 ? INK : INK, { bold: b.length <= 22, valign: 'middle' });
          }
        });
      } else {
        const rows = 3;
        const gapY = 0.16;
        const cardH = Math.min(1.55, (5.2 - 0.24 * (rows - 1)) / rows); // 1.55
        bullets.forEach((b, i) => {
          const cx = colX[i % 2];
          const cy = 1.62 + Math.floor(i / 2) * (cardH + gapY);
          addCard(slide, cx, cy, colW, cardH, 'FFFFFF', BORDER);
          const chipColor = i % 2 === 0 ? pal.primary : pal.secondary;
          addRect(slide, cx + 0.18, cy + 0.14, 0.42, 0.32, chipColor, null, 0, true);
          addText(slide, String(i + 1).padStart(2, '0'), cx + 0.18, cy + 0.14, 0.42, 0.32, 12, 'FFFFFF', { bold: true, align: 'center', valign: 'middle' });

          const fs = b.length > 45 ? 11 : 12;
          const textY = cy + 0.52;
          const textH = cardH - 0.60;
          const maxL = Math.min(3, linesForHeight(textH, fs));
          const fit = fitText(b, colW - 0.40, maxL, fs, 95);
          if (fit !== b) ctx.otherNotes.push('卡片要点完整原文：' + b);
          addText(slide, fit, cx + 0.20, textY, colW - 0.40, textH, fs, INK);
        });
      }
      return;
    }

    // Empty bullets & no table & no image: centered theme summary card.
    const concept = cleanStr(s.concept || s.summary || (ctx.proposal && ctx.proposal.concept) || s.subtitle || s.title || '核心主题');
    addCard(slide, 1.45, 2.15, 10.43, 3.9, 'FFFFFF', BORDER);
    addRect(slide, 1.45, 2.15, 10.43, 0.08, pal.primary, null, 0, false);
    addText(slide, '核心主张', 1.85, 2.55, 9.6, 0.36, 14, pal.primary, { bold: true, align: 'center' });
    addText(slide, fitText(concept, 9.4, linesForHeight(2.0, 20), 20, 120), 1.95, 3.15, 9.43, 2.0, 20, INK, { bold: true, align: 'center', valign: 'middle' });
  }

  function createPresentation(PptxGenJSClass, proposal, options) {
    const opts = options || {};
    let Ctor = PptxGenJSClass || (typeof window !== 'undefined' && window.PptxGenJS) || null;
    if (!Ctor && typeof require === 'function') {
      try { Ctor = require('../vendor/pptxgen.cjs.js'); } catch (e) { Ctor = null; }
    }
    if (Ctor && Ctor.default) Ctor = Ctor.default;
    if (!Ctor) throw new Error('PptxGenJS constructor is not available');

    const prop = proposal || {};
    const slides = opts.slides || prop.slides || [];
    const p = Object.assign({}, prop, { slides: slides });
    const imagesBase64 = opts.imagesBase64 || {};

    const paletteSrc = (prop && prop.palette) || {};
    const primary = hexColor(paletteSrc.primary, '4F46E5');
    const secondary = hexColor(paletteSrc.secondary, '7C3AED');
    const accent = hexColor(paletteSrc.accent, '06B6D4');

    const pptx = new Ctor();
    pptx.defineLayout({ name: 'WIDE_1333', width: SLIDE_W, height: SLIDE_H });
    pptx.layout = 'WIDE_1333';
    pptx.author = cleanStr(prop.author) || '创策工场';
    pptx.company = '创策工场';
    const deckTitle = cleanStr(prop.title) || (slides[0] && cleanStr(slides[0].title)) || '活动营销提案';
    pptx.subject = deckTitle;
    pptx.title = deckTitle;
    pptx.lang = 'zh-CN';

    const ctxBase = {
      proposal: p,
      imagesBase64: imagesBase64,
      options: opts,
      palette: { primary: primary, secondary: secondary, accent: accent },
    };

    const total = slides.length;
    slides.forEach((rawSlide, i) => {
      const s = rawSlide || {};
      const slide = pptx.addSlide();
      const ctx = Object.assign({}, ctxBase, { cur: s, otherNotes: [], tableNotes: [] });
      const layout = cleanStr(s.layout).toLowerCase();
      let kpis = normalizeKpis(s.kpis);

      if (layout === 'cover' || i === 0 && layout === '') {
        renderCover(slide, ctx, i + 1, total);
      } else {
        addCommonSkeleton(slide, ctx, i + 1, total);
        if (layout === 'toc') {
          renderToc(slide, ctx);
        } else if (layout === 'kpi' || kpis.length > 0) {
          if (!kpis.length) {
            const brief = (p.brief || {});
            kpis = [
              { value: String(brief.peopleTotal || 2000) + ' 人', label: '预计参与规模' },
              { value: String(brief.budgetTotalWan || 2000) + ' 万', label: '项目总预算' },
              { value: '全链路', label: '整合营销闭环' },
              { value: '数据驱动', label: '效果可衡量' },
            ];
          }
          renderKpiStrip(slide, ctx, kpis);
          if (s.table) {
            renderTableInto(slide, ctx, 3.02, 6.86, false);
          } else {
            cardsInRegion(slide, ctx, 3.05, 6.85);
          }
        } else if (layout === 'table' || s.table) {
          renderTableInto(slide, ctx, BODY_Y, 6.85, true);
        } else if (layout === 'visual_full') {
          renderVisualFull(slide, ctx);
        } else if (layout === 'visual_split') {
          renderVisualSplit(slide, ctx);
        } else {
          if (getImageRef(s)) {
            if (layout === 'visual_full' || layout === 'image') renderVisualFull(slide, ctx);
            else renderVisualSplit(slide, ctx);
          } else {
            renderCards(slide, ctx);
          }
        }
      }

      const notesParts = [];
      const baseNotes = cleanStr(s.notes);
      if (baseNotes) notesParts.push(baseNotes);
      if (ctx.tableNotes && ctx.tableNotes.length) {
        notesParts.push('【完整数据备注】\n' + ctx.tableNotes.join('\n'));
      }
      if (ctx.otherNotes && ctx.otherNotes.length) {
        notesParts.push('【补充原文】\n' + ctx.otherNotes.join('\n'));
      }
      if (notesParts.length && typeof slide.addNotes === 'function') {
        slide.addNotes(notesParts.join('\n\n'));
      }
    });

    return pptx;
  }

  // Compact cards for KPI pages (y=3.05..6.85) when bullets are present without table.
  function cardsInRegion(slide, ctx, yTop, yBottom) {
    const s = ctx.cur;
    const pal = ctx.palette;
    const rawBullets = normalizeBullets(s.bullets);
    const bullets = rawBullets.slice(0, 6);
    if (rawBullets.length > 6) ctx.otherNotes.push('其余要点：' + rawBullets.slice(6).join('；'));
    if (!bullets.length) {
      const concept = cleanStr(s.concept || s.summary || s.subtitle || s.title || '核心主题');
      addCard(slide, 1.45, yTop + 0.15, 10.43, (yBottom - yTop) - 0.3, 'FFFFFF', BORDER);
      addText(slide, fitText(concept, 9.4, linesForHeight(1.8, 16), 16, 120), 1.95, yTop + 0.4, 9.43, 1.8, 16, INK, { bold: true, align: 'center', valign: 'middle' });
      return;
    }
    const n = bullets.length;
    const cols = n === 1 ? 1 : 2;
    const rows = Math.ceil(n / cols);
    const gapX = 0.35;
    const gapY = 0.18;
    const colW = (12.43 - gapX * (cols - 1)) / cols;
    const availH = yBottom - yTop;
    const cardH = (availH - gapY * (rows - 1)) / rows;
    bullets.forEach((b, i) => {
      const cx = BODY_X + (i % cols) * (colW + gapX);
      const cy = yTop + Math.floor(i / cols) * (cardH + gapY);
      addCard(slide, cx, cy, colW, cardH, 'FFFFFF', BORDER);
      addRect(slide, cx, cy + 0.08, 0.06, Math.max(0.1, cardH - 0.16), i % 2 === 0 ? pal.primary : pal.secondary, null, 0, false);
      const fs = b.length > 45 ? 11.5 : 12.5;
      const fit = fitText(b, colW - 0.4, linesForHeight(cardH - 0.2, fs), fs, 110);
      if (fit !== b) ctx.otherNotes.push('要点完整原文：' + b);
      addText(slide, fit, cx + 0.2, cy + 0.1, colW - 0.38, cardH - 0.2, fs, INK, { valign: 'middle' });
    });
  }

  function uint8ToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    }
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, i, i + chunk));
    }
    if (typeof btoa === 'function') return btoa(binary);
    throw new Error('No base64 encoder available');
  }

  async function toPureBase64(out) {
    if (typeof out === 'string') {
      const idx = out.indexOf('base64,');
      return idx >= 0 ? out.slice(idx + 7) : out;
    }
    if (out && typeof Blob !== 'undefined' && out instanceof Blob) {
      if (typeof out.arrayBuffer === 'function') {
        return uint8ToBase64(new Uint8Array(await out.arrayBuffer()));
      }
      if (typeof FileReader !== 'undefined') {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
          reader.readAsDataURL(out);
        });
      }
    }
    if (out instanceof ArrayBuffer) return uint8ToBase64(new Uint8Array(out));
    if (ArrayBuffer.isView(out)) return uint8ToBase64(new Uint8Array(out.buffer, out.byteOffset, out.byteLength));
    throw new Error('Unsupported pptx.write output type: ' + typeof out);
  }

  async function buildPptxBase64(proposal, imagesBase64, slides) {
    const prop = proposal || {};
    const useSlides = slides || prop.slides || [];
    const p = Object.assign({}, prop, { slides: useSlides });
    const pptx = createPresentation(null, p, { imagesBase64: imagesBase64 || {}, slides: useSlides });
    const out = await pptx.write({ outputType: 'base64' });
    return toPureBase64(out);
  }

  function resolveBlob(out) {
    if (typeof Blob !== 'undefined') {
      if (out instanceof Blob) {
        return new Blob([out], { type: PPTX_MIME });
      }
      return new Blob([out], { type: PPTX_MIME });
    }
    return out;
  }

  async function downloadPptx(proposal, imagesBase64, filename, slides) {
    const prop = proposal || {};
    const useSlides = slides || prop.slides || [];
    const p = Object.assign({}, prop, { slides: useSlides });
    const pptx = createPresentation(null, p, { imagesBase64: imagesBase64 || {}, slides: useSlides });
    const out = await pptx.write({ outputType: 'blob' });
    const blob = resolveBlob(out);

    let name = cleanStr(filename) || '活动营销提案';
    if (!/\.pptx$/i.test(name)) name += '.pptx';

    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      (document.body || document.documentElement).appendChild(a);
      a.click();
      setTimeout(() => {
        try {
          if (a.parentNode) a.parentNode.removeChild(a);
          URL.revokeObjectURL(url);
        } catch (e) { /* noop */ }
      }, 1500);
      return { filename: name, url: url };
    }

    if (isNodeEnv()) {
      const fs = require('fs');
      const path = require('path');
      const target = path.resolve(name);
      if (out instanceof ArrayBuffer || ArrayBuffer.isView(out)) {
        fs.writeFileSync(target, Buffer.from(out instanceof ArrayBuffer ? new Uint8Array(out) : out));
      } else {
        const b64 = await toPureBase64(blob);
        fs.writeFileSync(target, Buffer.from(b64, 'base64'));
      }
      return { filename: name, path: target };
    }
    return { filename: name };
  }

  return {
    layoutVersion: '1.0.0',
    createPresentation: createPresentation,
    buildPptxBase64: buildPptxBase64,
    downloadPptx: downloadPptx,
  };
});
