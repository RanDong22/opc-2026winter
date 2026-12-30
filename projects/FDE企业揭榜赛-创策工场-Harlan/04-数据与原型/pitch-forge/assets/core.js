/* 创策工场 · 核心数据、解析、预算配平与流程引擎（UMD） */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PF = root.PF || {};
    root.PF.core = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const VERSION = '1.0.0';
  const BUDGET_TIERS = ['lean', 'standard', 'flagship'];
  const BUDGET_TIER_LABELS = { lean: '精简配置', standard: '标准配置', flagship: '旗舰配置' };
  const REQUIRED_MODULES = [
    '活动定位与创意主题',
    '前期招募方案',
    '传播推广方案',
    '招商赞助与商业合作方案',
    '活动形式及内容建议',
    '演讲嘉宾建议',
    '表演形式建议',
    '城市及场馆推荐',
    '交通、住宿及接待方案'
  ];

  function toNum(v, fallback) {
    const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function round1(n) {
    return Math.round(Number(n) * 10) / 10;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function fmtDate(y, m, d) {
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  /**
   * 最大余数法（largest remainder method）
   * 将 totalUnits（整数）按 weights 比例分配为整数刻度数组，返回整数数组且总和严格等于 totalUnits。
   */
  function largestRemainder(weights, totalUnits) {
    const n = weights.length;
    if (n === 0) return [];
    const total = Math.max(0, Math.round(Number(totalUnits) || 0));
    if (total === 0) return new Array(n).fill(0);
    const clean = weights.map(function (w) {
      const v = Number(w);
      return Number.isFinite(v) && v > 0 ? v : 0;
    });
    let sumW = clean.reduce(function (a, b) { return a + b; }, 0);
    const useW = sumW > 0 ? clean : new Array(n).fill(1);
    sumW = useW.reduce(function (a, b) { return a + b; }, 0);
    const quotas = useW.map(function (w) { return (total * w) / sumW; });
    const floors = quotas.map(function (q) { return Math.floor(q + 1e-12); });
    let assigned = floors.reduce(function (a, b) { return a + b; }, 0);
    let rem = total - assigned;
    const order = quotas.map(function (q, i) {
      return { i: i, frac: q - floors[i] };
    }).sort(function (a, b) {
      if (Math.abs(b.frac - a.frac) > 1e-12) return b.frac - a.frac;
      return a.i - b.i;
    });
    let k = 0;
    while (rem > 0) {
      floors[order[k % n].i] += 1;
      rem -= 1;
      k += 1;
    }
    while (rem < 0) {
      const idx = order[order.length - 1 - (Math.abs(rem) % n)].i;
      if (floors[idx] > 0) {
        floors[idx] -= 1;
        rem += 1;
      } else {
        break;
      }
    }
    return floors;
  }

  /**
   * 在 0.1 万元整数刻度上分配 amountWan，并配平 pct（0.1% 刻度）使总和严格为 100.0。
   * 默认严格使用最大余数法；当 alignIndependent 为 true 时，微调极小刻度使每个 pct 也等于四舍五入值。
   */
  /**
   * 将 0.1 刻度整数数组转为万元数组，并保证从左到右浮点累加严格等于 targetWan（同时刻度总和精确等于 targetTicks）。
   */
  function sumFloatArr(a) {
    let s = 0;
    for (let i = 0; i < a.length; i += 1) s += a[i];
    return s;
  }

  /**
   * 在不改变总刻度（0.1 万元整数刻度）与锁定项的前提下，对非锁定项做最小 0.1 刻度转移，
   * 使「按原行序从左到右累加 amountWan」的浮点结果严格等于 targetWan（或误差最小）。
   * 保持原数组行序与锁定项金额不变；不修改任何分项 pct 对应关系（由调用方据此重算 pct）。
   */
  function normalizeTicksForFloatSum(ticksIn, targetWan, lockedIdx) {
    const base = (Array.isArray(ticksIn) ? ticksIn : []).map(function (u) { const n = Number(u); return Number.isFinite(n) ? n : 0; });
    const n = base.length;
    if (!n) return base;
    const vals = function (arr) { return arr.map(function (u) { return u / 10; }); };
    const sumMatches = function (arr) {
      const sf = sumFloatArr(vals(arr));
      return sf === targetWan || Math.abs(sf - targetWan) < 1e-9;
    };
    if (sumMatches(base)) {
      if (sumFloatArr(vals(base)) === targetWan) return base;
    }
    // 若 base 已经非常接近且无严格解，再尝试；否则优先搜索。
    const locked = lockedIdx !== undefined && lockedIdx !== null && lockedIdx >= 0 && lockedIdx < n ? lockedIdx : -1;
    if (n < 2) return base;
    const exact = function (arr) { return sumFloatArr(vals(arr)) === targetWan; };
    // 一层（单次 0.1 刻度在两项间转移）优先，其次两层。
    const pairs = [];
    for (let i = 0; i < n; i += 1) {
      if (i === locked) continue;
      for (let j = 0; j < n; j += 1) {
        if (j === locked || i === j) continue;
        pairs.push([i, j]);
      }
    }
    let best = base.slice();
    let bestErr = Math.abs(sumFloatArr(vals(base)) - targetWan);
    const consider = function (arr) {
      const err = Math.abs(sumFloatArr(vals(arr)) - targetWan);
      if (err < bestErr) { best = arr.slice(); bestErr = err; }
      return exact(arr);
    };
    for (let pi = 0; pi < pairs.length; pi += 1) {
      const i = pairs[pi][0]; const j = pairs[pi][1];
      if (base[i] <= 0) continue;
      const one = base.slice(); one[i] -= 1; one[j] += 1;
      if (consider(one)) return one;
    }
    // 两层搜索
    if (n <= 16) {
      for (let pi = 0; pi < pairs.length; pi += 1) {
        const i = pairs[pi][0]; const j = pairs[pi][1];
        if (base[i] <= 0) continue;
        const one = base.slice(); one[i] -= 1; one[j] += 1;
        for (let pj = 0; pj < pairs.length; pj += 1) {
          const a = pairs[pj][0]; const b = pairs[pj][1];
          if (one[a] <= 0) continue;
          const two = one.slice(); two[a] -= 1; two[b] += 1;
          if (consider(two)) return two;
        }
      }
      // 三层兜底（小数组）
      if (bestErr >= 1e-9) {
        const p2 = pairs.slice(0, 90);
        for (let pi = 0; pi < p2.length; pi += 1) {
          const i = p2[pi][0]; const j = p2[pi][1];
          if (base[i] <= 0) continue;
          const one = base.slice(); one[i] -= 1; one[j] += 1;
          for (let pj = 0; pj < p2.length; pj += 1) {
            const a = p2[pj][0]; const b = p2[pj][1];
            if (one[a] <= 0) continue;
            const two = one.slice(); two[a] -= 1; two[b] += 1;
            for (let pk = 0; pk < p2.length; pk += 1) {
              const c = p2[pk][0]; const d = p2[pk][1];
              if (two[c] <= 0) continue;
              const three = two.slice(); three[c] -= 1; three[d] += 1;
              if (consider(three)) return three;
            }
          }
        }
      }
    }
    return best;
  }

  /**
   * 将 0.1 刻度整数数组转为万元数组，并保证从左到右浮点累加严格等于 targetWan（同时刻度总和精确等于 totalTicks）。
   */
  function ticksToExactAmounts(ticks, targetWan, lockedIdx) {
    const fixed = normalizeTicksForFloatSum(ticks, targetWan, lockedIdx);
    return fixed.map(function (u) { return u / 10; });
  }

  function exactPctArray(pctTicks) {
    // pctTicks 已按 0.1% 刻度配平且总和严格为 1000；按原顺序直接转成 1 位小数，禁止重排（否则分项占比会错位）
    return pctTicks.map(function (u) { return u / 10; });
  }

  function allocateAmountAndPct(weightTicks, totalTicks, alignIndependent) {
    let ticks = largestRemainder(weightTicks, totalTicks);
    if (alignIndependent && totalTicks > 0) {
      for (let iter = 0; iter < 3000; iter += 1) {
        const amounts = ticks.map(function (u) { return u / 10; });
        const indPctTicks = amounts.map(function (a) { return Math.round((a / (totalTicks / 10)) * 1000); });
        const sumInd = indPctTicks.reduce(function (a, b) { return a + b; }, 0);
        const diff = 1000 - sumInd;
        if (diff === 0) break;
        const biggest = ticks.indexOf(Math.max.apply(null, ticks));
        if (diff > 0) {
          // 需要一个接近 0.5 但略低于 0.5 的项跨过进位线
          let bestIdx = -1;
          let bestFrac = -1;
          for (let i = 0; i < ticks.length; i += 1) {
            const raw = (amounts[i] / (totalTicks / 10)) * 1000;
            const frac = raw - Math.floor(raw);
            if (frac < 0.5 && frac > bestFrac) { bestFrac = frac; bestIdx = i; }
          }
          if (bestIdx < 0 || bestIdx === biggest) bestIdx = (biggest + 1) % ticks.length;
          const rawB = (amounts[bestIdx] / (totalTicks / 10)) * 1000;
          const needed = Math.max(1, Math.ceil(((0.5 - (rawB - Math.floor(rawB))) * totalTicks) / 1000) + 1);
          const move = Math.min(needed, Math.max(0, ticks[biggest] - 1));
          if (move <= 0) break;
          ticks[biggest] -= move;
          ticks[bestIdx] += move;
        } else {
          // diff < 0：需要一个接近 0.5 但略高于 0.5 的项退过进位线
          let bestIdx = -1;
          let bestFrac = 2;
          for (let i = 0; i < ticks.length; i += 1) {
            if (i === biggest) continue;
            const raw = (amounts[i] / (totalTicks / 10)) * 1000;
            const frac = raw - Math.floor(raw);
            if (frac >= 0.5 && frac < bestFrac && ticks[i] > 1) { bestFrac = frac; bestIdx = i; }
          }
          if (bestIdx < 0) break;
          const rawB = (amounts[bestIdx] / (totalTicks / 10)) * 1000;
          const needed = Math.max(1, Math.ceil(((rawB - Math.floor(rawB) - 0.5) * totalTicks) / 1000) + 1);
          const move = Math.min(needed, ticks[bestIdx]);
          ticks[bestIdx] -= move;
          ticks[biggest] += move;
        }
      }
    }
    const finalAmounts = ticksToExactAmounts(ticks, totalTicks / 10);
    const finalTicks = finalAmounts.map(function (a) { return Math.round(a * 10); });
    const pctTicks = largestRemainder(finalTicks, 1000);
    return { ticks: finalTicks, amounts: finalAmounts, pcts: exactPctArray(pctTicks) };
  }

  function pickSaturdayInWindow(year, month, minDay, maxDay, preferredDay) {
    const candidates = [];
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    for (let d = Math.max(1, minDay); d <= Math.min(daysInMonth, maxDay); d += 1) {
      const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      if (dow === 6) candidates.push(d);
    }
    if (!candidates.length) return Math.min(daysInMonth, Math.max(minDay, preferredDay));
    candidates.sort(function (a, b) {
      const da = Math.abs(a - preferredDay);
      const db = Math.abs(b - preferredDay);
      return da !== db ? da - db : a - b;
    });
    return candidates[0];
  }

  function isAutoIndustry(industry, rawText, title) {
    const ind = String(industry || '');
    if (ind === '新能源汽车') return true;
    const probe = ind + ' ' + String(title || '');
    if (/新能源汽车|新车上市|新车发布|试驾|车主/.test(probe)) return true;
    if (!ind && /汽车|车主|新车|试驾|经销商/.test(String(rawText || ''))) return true;
    return false;
  }

  function parseBrief(text) {
    const rawText = text == null ? '' : String(text);
    const t = rawText.replace(/\r\n?/g, '\n');

    // 1. 标题
    let title = '';
    const nameMatch = t.match(/活动名称\s*[：:]\s*([^。\n（(]+)/);
    if (nameMatch) title = nameMatch[1].trim();
    if (!title) {
      const firstLine = t.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)[0] || '';
      title = firstLine.replace(/^#+\s*/, '').slice(0, 42).trim();
    }
    if (!title) title = '大型品牌年度整合营销活动';

    // 2. 行业识别
    let industry = '综合活动营销';
    if (/新能源汽车|车主|新车|试驾|经销商|座舱|驾控|充换电/.test(t)) {
      industry = '新能源汽车';
    } else if (/博主|粉丝|平台|创作者|内容生态|UP主|达人/.test(t)) {
      industry = '互联网平台/内容生态';
    } else if (/医药|医疗|临床|医生/.test(t)) {
      industry = '医药健康';
    } else if (/银行|金融|保险|基金|证券/.test(t)) {
      industry = '金融保险';
    } else if (/文旅|景区|旅游|酒店集团/.test(t)) {
      industry = '文旅消费';
    } else if (/汽车/.test(t)) {
      industry = '新能源汽车';
    }

    // 3. 时间与推荐落地日期（用 UTC Date 核实周六）
    const ymMatch = t.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月(?:\s*([上中下])旬|\s*(\d{1,2})\s*[日号])?/);
    const tenMatch = t.match(/([上中下])旬/);
    let year = 2027;
    let month = isAutoIndustry(industry, t, title) ? 5 : 4;
    let xun = tenMatch ? tenMatch[1] : '中';
    let specificDay = null;
    if (ymMatch) {
      year = Number(ymMatch[1]);
      month = Number(ymMatch[2]);
      if (ymMatch[3]) xun = ymMatch[3];
      if (ymMatch[4]) specificDay = Number(ymMatch[4]);
    }
    if (!ymMatch) {
      const mOnly = t.match(/(\d{1,2})\s*月(?:\s*([上中下])旬)?/);
      if (mOnly) {
        month = Number(mOnly[1]);
        if (mOnly[2]) xun = mOnly[2];
      }
    }
    let dateText = '';
    const dtM = t.match(/20\d{2}\s*年\s*\d{1,2}\s*月\s*(?:[上中下]旬|\d{1,2}\s*[日号])?/);
    if (dtM) {
      dateText = dtM[0].replace(/\s+/g, ' ').trim();
    } else {
      dateText = year + ' 年 ' + month + ' 月' + (specificDay ? specificDay + ' 日' : xun + '旬');
    }
    let eventDay;
    if (specificDay && specificDay >= 1 && specificDay <= 31) {
      eventDay = specificDay;
    } else if (xun === '上') {
      eventDay = pickSaturdayInWindow(year, month, 1, 10, 8);
    } else if (xun === '下') {
      eventDay = pickSaturdayInWindow(year, month, 21, 31, 24);
    } else {
      const pref = month === 5 ? 15 : 17;
      eventDay = pickSaturdayInWindow(year, month, 11, 20, pref);
    }
    const eventDate = fmtDate(year, month, eventDay);

    // 4. 人数与预算
    let peopleTotal = 0;
    const peoplePatterns = [
      /(?:活动规模|现场规模|预计规模|总人数|总规模|活动人数|现场人数|到场人数|活动人数规模|规模)\s*(?:约|预计|为|达|近|控制?在)?\s*([\d,]+)\s*人/,
      /(?:现场)?预计\s*(?:活动)?(?:规模)?\s*(?:约)?\s*([\d,]+)\s*人/,
      /(?:约)\s*([\d,]+)\s*人/,
      /([\d,]+)\s*人(?!\/)/g
    ];
    for (let pi = 0; pi < peoplePatterns.length; pi += 1) {
      const re = peoplePatterns[pi];
      re.lastIndex = 0;
      const m = re.exec(t);
      if (m) {
        // 对兜底正则跳过表格行内的“| 1000 人”误配总规模的情况：优先非管道前缀
        if (pi === 3) {
          const globalRe = /([\d,]+)\s*人(?!\/)/g;
          let gm;
          while ((gm = globalRe.exec(t)) !== null) {
            const before = t.slice(Math.max(0, gm.index - 12), gm.index);
            if (/\|\s*$/.test(before)) continue;
            if (Number(gm[1].replace(/,/g, '')) >= 10) {
              peopleTotal = Number(gm[1].replace(/,/g, ''));
              break;
            }
          }
          if (peopleTotal > 0) break;
          continue;
        }
        peopleTotal = Number(m[1].replace(/,/g, ''));
        if (peopleTotal > 0) break;
      }
    }

    let budgetTotalWan = 0;
    const budgetPatterns = [
      /(?:总预算|预算规模|整体预算|预算金额|项目预算|预算)\s*(?:约|为|共|控制在)?\s*([\d,.]+)\s*万(?:元)?/,
      /([\d,.]+)\s*万元/,
      /([\d,.]+)\s*万(?![\d万亿人])/
    ];
    for (let bi = 0; bi < budgetPatterns.length; bi += 1) {
      const m = budgetPatterns[bi].exec(t);
      if (m) {
        const val = Number(m[1].replace(/,/g, ''));
        if (Number.isFinite(val) && val > 0) {
          budgetTotalWan = val;
          break;
        }
      }
    }

    // 5. 四类受众人群
    const groups = [];
    const seenNames = {};
    const lines = t.split('\n');
    const pipeRe = /^\s*([^|\n]{2,32}?)\s*[|｜]\s*(?:预计人数|人数|规模)?\s*([\d,]+)\s*人\s*(?:[|｜]\s*(.*))?$/;
    const colonRe = /^\s*([^\s：:|｜]{2,24}?)\s*[：:]\s*([\d,]+)\s*人\s*[，,]?\s*(.*)$/;
    for (let li = 0; li < lines.length && groups.length < 4; li += 1) {
      const line = lines[li].trim();
      if (!line) continue;
      let m = pipeRe.exec(line);
      if (!m && line.indexOf('|') === -1 && line.indexOf('｜') === -1) {
        m = colonRe.exec(line);
      }
      if (!m) continue;
      let gName = m[1].replace(/^\d+[.、]\s*/, '').trim();
      if (/人群|模块|预算|时间|地点|周期/.test(gName)) continue;
      const cnt = Number(m[2].replace(/,/g, ''));
      if (!Number.isFinite(cnt) || cnt <= 0) continue;
      if (seenNames[gName]) continue;
      seenNames[gName] = true;
      groups.push({ name: gName, count: cnt, needs: String(m[3] || '').replace(/[|｜]\s*$/, '').trim() || '现场参与与专属体验' });
    }

    const isAuto = isAutoIndustry(industry, t, title);
    const defaultGroups = isAuto ? [
      { name: '车主代表', ratio: 0.45, needs: '新车品鉴、车主荣誉、社群共创、露营派对及推荐权益' },
      { name: '意向客户与粉丝', ratio: 0.275, needs: '近距离看车、试乘试驾、科技互动、下订礼遇及直播福利' },
      { name: '媒体嘉宾', ratio: 0.15, needs: '新车技术解读、动态试驾、专访拍摄、行业报道及素材获取' },
      { name: '经销商及合作伙伴', ratio: 0.125, needs: '商务政策宣讲、渠道激励、生态合作对接及供应链交流' }
    ] : (industry === '互联网平台/内容生态' ? [
      { name: '平台优选博主', ratio: 0.5, needs: '年度荣誉、内容展示、舞台曝光、品牌合作、社交连接及创作者交流' },
      { name: '粉丝团代表', ratio: 0.25, needs: '近距离参与、应援互动、粉丝荣誉、博主见面、内容打卡及专属体验' },
      { name: '媒体嘉宾', ratio: 0.1, needs: '新闻发布、内容采访、素材拍摄、行业报道及平台生态信息获取' },
      { name: '客户及合作伙伴', ratio: 0.15, needs: '品牌展示、商务洽谈、赞助权益兑现、资源对接及行业交流' }
    ] : [
      { name: '核心嘉宾代表', ratio: 0.4, needs: '专属接待、前排观礼、深度交流与荣誉表彰' },
      { name: '粉丝及核心用户', ratio: 0.3, needs: '互动体验、打卡传播与限定权益领取' },
      { name: '媒体嘉宾', ratio: 0.1, needs: '新闻采访、素材拍摄与发稿支持' },
      { name: '合作伙伴代表', ratio: 0.2, needs: '商务洽谈、权益兑现与资源对接' }
    ]);

    if (peopleTotal <= 0) {
      if (groups.length > 0) {
        peopleTotal = groups.reduce(function (s, g) { return s + g.count; }, 0);
      } else {
        peopleTotal = isAuto ? 800 : (industry === '互联网平台/内容生态' ? 2000 : 500);
      }
    }
    if (budgetTotalWan <= 0) budgetTotalWan = isAuto ? 800 : (industry === '互联网平台/内容生态' ? 2000 : 100);

    let filledDefault = false;
    if (groups.length < 4) {
      for (let di = 0; di < defaultGroups.length && groups.length < 4; di += 1) {
        const dg = defaultGroups[di];
        if (seenNames[dg.name]) continue;
        groups.push({ name: dg.name, count: Math.max(1, Math.round(peopleTotal * dg.ratio)), needs: dg.needs });
        seenNames[dg.name] = true;
        filledDefault = true;
      }
    }
    // 若补齐了兜底组或合计与总人数不一致，则按整数人数最大余数法校准到 peopleTotal（当明确解析出 4 组且合计相符时保持原值）
    const groupSum = groups.reduce(function (s, g) { return s + g.count; }, 0);
    if (groups.length > 0 && groupSum !== peopleTotal && (filledDefault || groups.length < 4 || peopleTotal > 0)) {
      // 对明确给出 4 组且用户故意制造不一致的输入保持原值；仅在补齐默认组时重配平
      if (filledDefault) {
        const intCounts = largestRemainder(groups.map(function (g) { return g.count; }), peopleTotal);
        groups.forEach(function (g, i) { g.count = intCounts[i]; });
      }
    }

    // 6. 配套人员角色
    let supportRoles = [];
    const supLine = t.match(/配套人员[^。\n]*?(?:工作人员|志愿者)[^。\n]*/);
    if (supLine) {
      const seg = supLine[0].replace(/^.*?除上述人员外[，,]?\s*(?:还需|需)?\s*(?:统筹|考虑)?\s*/, '')
        .replace(/^.*?另需统筹\s*/, '').replace(/^.*?还需统筹\s*/, '');
      const names = seg.split(/[、，,及和与]/).map(function (s) {
        return s.replace(/等.*$/, '').replace(/的管理.*$/, '').replace(/管理.*$/, '').trim();
      }).filter(function (s) { return s.length >= 2 && s.length <= 12 && !/统筹|人员管理/.test(s); });
      supportRoles = Array.from(new Set(names));
    }
    if (supportRoles.length < 5) {
      const baseRoles = isAuto
        ? ['工作人员', '志愿者', '安保人员', '医疗急救团队', '驾控教练与安全员', '演艺人员', '媒体摄制团队', '充电与救援保障组']
        : ['工作人员', '志愿者', '安保人员', '医疗急救团队', '媒体摄制团队', '品牌方执行人员', '演艺人员', '临时嘉宾'];
      supportRoles = Array.from(new Set(supportRoles.concat(baseRoles)));
    }

    // 7. 活动形式标签与目标
    const formTags = [];
    const formRules = isAuto ? [
      [/外展|市集|露营/, '城市外展市集'],
      [/上市|发布|新车/, '新车上市发布会'],
      [/试驾|驾控|泊车/, '深度试乘试驾'],
      [/直播|转播/, '全程传播直播'],
      [/车主|社群|车友/, '车主社群嘉年华']
    ] : [
      [/市集/, '外围市集'],
      [/盛典|大会/, '年度主盛典'],
      [/互动|分区/, '分区互动体验'],
      [/直播|连麦/, '传播直播'],
      [/颁奖|荣誉/, '年度荣誉表彰']
    ];
    formRules.forEach(function (r) { if (r[0].test(t)) formTags.push(r[1]); });
    if (!formTags.length) formTags.push('主题发布', '现场互动', '传播直播');

    let goals = [];
    const goalBlock = t.match(/目标包括[：:]([^。\n]+)/) || t.match(/目标[：:]([^。\n]+)/);
    if (goalBlock) {
      goals = goalBlock[1].split(/[；;。]/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 4; });
    }
    if (goals.length < 3) {
      goals = isAuto ? [
        '强化品牌高端智能形象与新车科技感认知',
        '提升新车上市订单线索转化与深度试驾体验率',
        '增强老车主推荐意愿（NPS）与车主社群归属感',
        '沉淀可复用的车主运营机制与品牌传播资产'
      ] : [
        '强化平台博主生态凝聚力与创作者长期荣誉感',
        '增强粉丝参与感与平台认同感，提供近距离共创机会',
        '提升平台品牌影响力，打造年度行业传播事件',
        '促进商业合作转化，为品牌客户提供线下营销场景',
        '形成可长期复用的活动 IP 与视觉、招商、内容资产'
      ];
    }

    return {
      title: title,
      industry: industry,
      dateText: dateText,
      eventDate: eventDate,
      peopleTotal: Math.round(peopleTotal),
      budgetTotalWan: budgetTotalWan,
      audienceGroups: groups.slice(0, 4),
      supportRoles: supportRoles,
      formTags: formTags,
      goals: goals,
      requiredModules: REQUIRED_MODULES.slice(),
      sourceName: isAuto ? '新能源汽车新车上市发布暨车主嘉年华 Brief' : (industry === '互联网平台/内容生态' ? '平台博主粉丝年度大会盛典 Brief（脱敏参数）' : '自定义导入 Brief'),
      rawText: rawText
    };
  }

  // XML 工具与 docx 文本抽取
  function decodeXmlEntities(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (m, ent) {
      if (ent === 'amp') return '&';
      if (ent === 'lt') return '<';
      if (ent === 'gt') return '>';
      if (ent === 'quot') return '"';
      if (ent === 'apos') return "'";
      if (ent[1] === 'x' || ent[1] === 'X') return String.fromCodePoint(parseInt(ent.slice(2), 16));
      return String.fromCodePoint(parseInt(ent.slice(1), 10));
    });
  }

  function extractTagBlocks(xml, tag) {
    const blocks = [];
    const openRe = new RegExp('<' + tag + '(?=[\\s>/])[^>]*?(/?)>', 'g');
    let m;
    while ((m = openRe.exec(xml)) !== null) {
      if (m[1] === '/') {
        blocks.push({ inner: '', full: m[0] });
        continue;
      }
      let depth = 1;
      let pos = openRe.lastIndex;
      const scanRe = new RegExp('<\\/?' + tag + '(?=[\\s>/])[^>]*?(/?)>', 'g');
      scanRe.lastIndex = pos;
      let sm;
      while ((sm = scanRe.exec(xml)) !== null) {
        const isClose = sm[0][1] === '/';
        const isSelfClose = sm[1] === '/';
        if (!isClose && !isSelfClose) depth += 1;
        else if (isClose) depth -= 1;
        if (depth === 0) {
          blocks.push({ inner: xml.slice(pos, sm.index), full: xml.slice(m.index, scanRe.lastIndex) });
          openRe.lastIndex = scanRe.lastIndex;
          break;
        }
      }
      if (depth !== 0) break;
    }
    return blocks;
  }

  function paragraphText(pXml) {
    const tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>/g;
    let out = '';
    let m;
    while ((m = tokenRe.exec(pXml)) !== null) {
      if (m[1] !== undefined) out += decodeXmlEntities(m[1]);
      else if (m[0].indexOf('w:tab') !== -1) out += '\t';
      else out += '\n';
    }
    return out;
  }

  function extractDocxText(arrayBuffer, fflateRef) {
    let fflate = fflateRef || null;
    if (!fflate && typeof window !== 'undefined' && window.fflate) fflate = window.fflate;
    if (!fflate && typeof require === 'function') {
      try { fflate = require('../vendor/fflate.umd.js'); } catch (e) {
        try { fflate = require('./vendor/fflate.umd.js'); } catch (e2) { fflate = null; }
      }
    }
    if (!fflate || typeof fflate.unzipSync !== 'function') {
      throw new Error('未找到可用的 fflate 解压库，请先加载 vendor/fflate.umd.js 或传入 fflateRef');
    }
    let u8;
    if (arrayBuffer instanceof Uint8Array) {
      u8 = new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength);
    } else if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(arrayBuffer)) {
      u8 = new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength);
    } else if (typeof ArrayBuffer !== 'undefined' && arrayBuffer instanceof ArrayBuffer) {
      u8 = new Uint8Array(arrayBuffer);
    } else if (arrayBuffer && typeof arrayBuffer.byteLength === 'number' && typeof arrayBuffer.slice === 'function') {
      u8 = new Uint8Array(arrayBuffer.slice(0));
    } else {
      throw new Error('extractDocxText 需要 ArrayBuffer、Buffer 或 Uint8Array 输入');
    }
    const unzipped = fflate.unzipSync(new Uint8Array(u8));
    let docXmlBytes = unzipped['word/document.xml'];
    if (!docXmlBytes) {
      const key = Object.keys(unzipped).find(function (k) { return /word\/document\.xml$/i.test(k); });
      if (key) docXmlBytes = unzipped[key];
    }
    if (!docXmlBytes) throw new Error('该文件不是有效的 .docx 文档（缺少 word/document.xml）');
    let xml;
    if (typeof TextDecoder !== 'undefined') {
      xml = new TextDecoder('utf-8').decode(docXmlBytes);
    } else if (typeof Buffer !== 'undefined') {
      xml = Buffer.from(docXmlBytes).toString('utf-8');
    } else {
      let bin = '';
      for (let i = 0; i < docXmlBytes.length; i += 1) bin += String.fromCharCode(docXmlBytes[i]);
      xml = decodeURIComponent(escape(bin));
    }

    const bodyMatch = xml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
    const bodyXml = bodyMatch ? bodyMatch[1] : xml;
    // 顶层块按文档顺序解析（段落与表格交错保留顺序）
    const lines = [];
    let cursor = 0;
    const topRe = /<w:tbl(?=[\s>])|<w:p(?=[\s/>])/g;
    let tm;
    while ((tm = topRe.exec(bodyXml)) !== null) {
      if (tm.index < cursor) continue;
      if (tm[0].indexOf('tbl') !== -1) {
        const blocks = extractTagBlocks(bodyXml.slice(tm.index), 'w:tbl');
        if (!blocks.length) break;
        const tblXml = blocks[0].full;
        const rows = extractTagBlocks(tblXml, 'w:tr');
        rows.forEach(function (r) {
          const cells = extractTagBlocks(r.inner, 'w:tc').map(function (c) {
            return extractTagBlocks(c.inner, 'w:p').map(function (p) { return paragraphText(p.inner); }).filter(Boolean).join(' ');
          });
          lines.push(cells.join(' | '));
        });
        cursor = tm.index + tblXml.length;
        topRe.lastIndex = cursor;
      } else {
        const blocks = extractTagBlocks(bodyXml.slice(tm.index), 'w:p');
        if (!blocks.length) break;
        const pFull = blocks[0].full;
        lines.push(paragraphText(blocks[0].inner));
        cursor = tm.index + pFull.length;
        topRe.lastIndex = cursor;
      }
    }
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // ── 预算模型与配平 ─────────────────────────────────────────────────────────
  const PRIORITY_P0 = 'P0 刚性保障';
  const PRIORITY_P1 = 'P1 核心体验';
  const PRIORITY_P2 = 'P2 体验升级';

  const OFFICIAL_BUDGET_DEFS = [
    {
      id: 'b1', category: '舞美搭建与主舞台硬体', weights: { lean: 11.5, standard: 16.5, flagship: 20.5 }, priority: PRIORITY_P1,
      basis: { lean: '主舞台 600㎡ 标准桁架+单层直幕 LED 主屏约 180㎡，含搭拆、配重与结构检测约 3200 元/㎡（主结构面积口径）', standard: '主舞台 800㎡ 定制弧形桁架+异形环幕 LED 主屏约 260㎡ 与 30m 延伸星环跑道，含搭拆人工及结构配重约 4100 元/㎡', flagship: '主舞台 1000㎡ 双层钢结构+沉浸式环幕冰屏与升降矩阵舞台+机械开合星门，含定制数控系统与搭拆约 5100 元/㎡' },
      note: '含结构安全评估与第三方验收，未经签字不得进人彩排'
    },
    {
      id: 'b2', category: '灯光音响与视频控台', weights: { lean: 7.5, standard: 9.5, flagship: 11.5 }, priority: PRIORITY_P0,
      basis: { lean: '线阵列音响 24 只+基础光束灯/染色灯 120 台+双机热备数字调音台与播放系统，打包租赁 3 天约 150 万元', standard: 'L-Acoustics 级线阵列 40 只+智能光束/切割/染色灯 220 台+激光 12 台+MA 灯光/FOH 音响/PVP 视频三控台双备份，含技术团队', flagship: '全景声沉浸式音响系统+全进口切割灯/频闪矩阵 380 台+激光秀 20 台+冗余光纤环网与双导播切换台，含首席灯光音响师驻场' },
      note: '含 2 天进场调试与 1 次带妆联排'
    },
    {
      id: 'b3', category: '创意视觉与多媒体内容制作', weights: { lean: 5.5, standard: 8.5, flagship: 11.5 }, priority: PRIORITY_P1,
      basis: { lean: '主 KV 延展、开场片 1 支、年度混剪 1 支、基础颁奖包装模板 10 套，二维包装为主约 110 万元', standard: '主 KV 三维动态演绎、定制开场 CG 大片（90 秒）、12 支奖项定制包装+3D mapping 特效、12 位人物故事短片精剪与数据可视化动效', flagship: '好莱坞级视效团队定制裸眼 3D 开场大片、虚拟人实时动捕数字分身、AR 虚拟舞台叠加直播渲染与 20 支电影级人物纪录片' },
      note: '内容制作分 3 次审片（脚本/样片/成片），避免临演返工'
    },
    {
      id: 'b4', category: '博主与嘉宾邀请及接待', weights: { lean: 8.5, standard: 12.5, flagship: 16.5 }, priority: PRIORITY_P1,
      basis: { lean: '核心头部博主差旅补贴 80 人×0.8 万元、特邀分享嘉宾 15 人×1.2 万元及商务舱/套房升级精选名额，控制非核心接待', standard: '头部及成长型博主差旅补贴 200 人×0.75 万元、特邀嘉宾 30 人×1.5 万元、头部嘉宾专项邀约服务与 VIP 休息室专属礼遇', flagship: '头部标杆博主专项邀约 300 人×0.9 万元、行业影响力嘉宾及明星级特邀嘉宾 50 人×2.2 万元、专车一对一礼宾与专属造型团队' },
      note: '所有嘉宾均为拟邀方向，邀约结果以正式签约为准'
    },
    {
      id: 'b5', category: '表演演艺与版权', weights: { lean: 6.0, standard: 10.5, flagship: 15.5 }, priority: PRIORITY_P2,
      basis: { lean: '平台原生达人乐队/舞团共创 4 个节目（无天价商演报价），词曲公播与邻接权打包授权约 40 万元', standard: '6 个定制舞台节目（含青年歌手、现代舞团、电音组合与博主跨界合作），含艺人劳务、乐队老师及音乐版权授权', flagship: '明星级歌手压轴演出+知名电子音乐制作人定制主题曲+大型歌舞秀与无人机编队（室内替代激光编队），含词曲/录音/邻接权全链路买断式授权' },
      note: '版权覆盖现场公演、网络直播与 90 天回放切片权'
    },
    {
      id: 'b6', category: '外围市集与展位搭建', weights: { lean: 9.5, standard: 11.0, flagship: 12.5 }, priority: PRIORITY_P1,
      basis: { lean: '外围 45 个标准 18㎡ 模块化环保型材展位+基础电装+公共区域美陈，含重复利用率高的可拆装结构约 2800 元/㎡', standard: '外围 60 个分级主题展位（9㎡/18㎡/36㎡）+3 处大型粉丝互动打卡装置+公共休闲补给站+品牌直播舱 6 座，含消防阻燃材料与搭拆', flagship: '外围 80 个沉浸式品牌主题馆与定制创意快闪店+双层博主内容市集街区+智能互动灯光艺术装置群+环保可循环展具升级' },
      note: '品牌特装管理费、押金与押金退还机制另列展商手册'
    },
    {
      id: 'b7', category: '招募与传播投放', weights: { lean: 16.5, standard: 11.0, flagship: 9.0 }, priority: PRIORITY_P1,
      basis: { lean: '集中资源投向站内信息流与搜索热榜、精准博主粉丝定向投放（ROI 优先）及少量站外开屏，信息流 CPM 约 35–48 元测算', standard: '站内开屏/热搜话题/创作者任务中心+抖音微博 B站小红书四平台组合投放，含 PR 媒体深度稿 60 篇、KOL 二次扩散与线下地铁灯箱', flagship: '全域现象级传播战役：城市地标灯光秀联动、核心商圈户外大屏矩阵、头部明星/KOL 矩阵官宣、开屏联投与线下主题快闪巴士巡游' },
      note: '站外投放按 CPM/CPL/CPA 分段核销，未达保底曝光按比例返量'
    },
    {
      id: 'b8', category: '直播技术与多机位摄制', weights: { lean: 7.0, standard: 7.5, flagship: 7.5 }, priority: PRIORITY_P0,
      basis: { lean: '6 机位高清直播（含 1 路竖屏专属机位）+双路推流编码器+5G 聚合回传备份+导播包装团队，按 10 小时制播测算', standard: '8 机位 4K 转播车级讯道系统（含摇臂、斯坦尼康、轨道与竖屏专属机位）+多平台分发推流+即时回看慢动作+200 条短视频切片团队驻场', flagship: '12 机位电影级讯道（含高速摄影机、航拍无人机与 AR 虚拟演播室）+杜比视界直播制作+双专线物理隔离光缆保障与全球 CDN 加速分发' },
      note: '网络采用主备双运营商专线+5G 聚合三链路热备'
    },
    {
      id: 'b9', category: '酒店住宿与交通接驳', weights: { lean: 6.5, standard: 5.5, flagship: 4.5 }, priority: PRIORITY_P0,
      basis: { lean: '协议酒店 320 间夜（均价 680 元/间夜）+接送大巴 20 班次（单趟 1600 元）+嘉宾商务车 15 台×2 天，面向受邀核心博主与媒体', standard: '协议酒店 480 间夜（均价 750 元/间夜）+机场/高铁站往返穿梭巴士 36 班次+贵宾礼宾车 25 台×2 天+馆外夜间散场应急摆渡车 12 台', flagship: '高星协议酒店 650 间夜（均价 880 元/间夜）+定点专车机场接送+城市主题接驳巴士 50 班次+24 小时贵宾调度车队与行李直达服务' },
      note: '预留 5% 弹性房量以实际入住核销，未入住不付费'
    },
    {
      id: 'b10', category: '餐饮茶歇与物料证件', weights: { lean: 4.5, standard: 3.8, flagship: 2.8 }, priority: PRIORITY_P0,
      basis: { lean: '工作餐盒 4500 份×45 元+媒体/嘉宾茶歇 2000 人次×80 元+基础防伪证件 6000 张+基础导视物料', standard: '分级欢迎晚宴与嘉宾自助餐、全天候茶歇补给（2800 人次×120 元）、全员工作餐 6000 份×55 元、NFC 防伪芯片证件与定制伴手礼 2200 份', flagship: '品牌定制主题欢迎晚宴、米其林团队定制茶歇与 VIP 私宴、低糖轻食健康餐线、NFC+生物核验双因子证件与设计师联名高定礼盒 2500 份' },
      note: '餐饮供应商须具备食品经营许可证与 48 小时留样制度'
    },
    {
      id: 'b11', category: '安保消防医疗与保险报批', weights: { lean: 10.5, standard: 8.0, flagship: 6.0 }, priority: PRIORITY_P0,
      basis: { lean: '持证安保 180 人×2 天、防爆安检门 12 通道、消防巡查组、驻场医护 8 人+救护车 2 台、公众责任险与观众意外险', standard: '持证安保 260 人（含内场秩序与外围防聚集）+智能 X 光机与安检门 16 通道+公安报备对接+消防微站 2 处+医疗点 3 个（含 AED）+救护车 3 台+公众责任险（保额 5000 万）与全员意外险', flagship: '高级别防恐防踩踏安保体系 350 人（含特警协勤对接）+毫米波无感安检通道+警犬防爆排查+三甲医院绿色通道协议+高保额活动取消险与恶劣天气险' },
      note: '刚性不可削减项，优先确保大型群众性活动安全许可获批'
    },
    {
      id: 'b12', category: '项目执行与应急预备金', weights: { lean: 7.5, standard: 6.5, flagship: 5.0 }, priority: PRIORITY_P0,
      basis: { lean: '全案项目管理团队 80 人天统筹执行费、第三方审计监理费及不少于总预算 3% 的不可预见应急预备金', standard: '全案 PMO 项目管理（含 3 轮全要素演练）、第三方舞美/消防/票务安全监理、临时变更管理费及总预算 3.5% 的应急预备金池', flagship: '国际级 PMO 与全链路数字孪生彩排预演管理、双保险安全顾问团队、专属应急指挥调度中心及总预算 2.8% 的高流动性应急预备金' },
      note: '预备金动用须客户负责人与项目总控双签书面审批'
    }
  ];

  const AUTO_BUDGET_DEFS = [
    {
      id: 'b1', category: '舞台舞美与新车揭幕装置', weights: { lean: 12.0, standard: 17.5, flagship: 22.0 }, priority: PRIORITY_P1,
      basis: { lean: '主发布会舞台 500㎡ 桁架与主 LED 屏 150㎡、电动幕布揭幕机构 1 套，含搭拆与测试约 3400 元/㎡', standard: '主舞台 650㎡ 无柱极简悬浮结构+超宽弧形 LED 屏 220㎡+新车定制液压旋转升降揭幕台与星空幕帘联动，含承重核验约 4300 元/㎡', flagship: '沉浸式光影地屏+天幕环屏剧场舞台、机械翻转裸眼 3D 揭幕装置与新车动态驶出坡道，含数控编程与双备份系统约 5200 元/㎡' },
      note: '新车上下台坡道坡度与承重须经整车整备质量复核'
    },
    {
      id: 'b2', category: '试乘试驾车辆调度与场地', weights: { lean: 10.0, standard: 12.5, flagship: 13.5 }, priority: PRIORITY_P1,
      basis: { lean: '动态试驾道平整硬化与锥桶隔离 6000㎡、试驾车辆 18 台×3 天调度整备、专业试驾教练 12 人及充电桩租赁', standard: '全封闭硬化试驾大道与自动泊车科目场 10000㎡、试驾展车 30 台往返运输与美容充电、金牌驾控教练 20 人、计时与赛车级遥测设备', flagship: '国际标准多科目动态试驾场（含湿滑路面模拟/麋鹿测试区）15000㎡、试驾车辆 45 台专属调度、冠军车手教练团驻场与实时圈速转播系统' },
      note: '试驾路线实行物理硬隔离，行人禁止穿越试驾道'
    },
    {
      id: 'b3', category: '灯光音响与转播直播', weights: { lean: 9.5, standard: 10.5, flagship: 11.0 }, priority: PRIORITY_P0,
      basis: { lean: '线阵列音响 24 只+光束染色灯 120 台+6 机位高清直播与导播团队，含 3 天租赁与技术驻场', standard: '沉浸式扩声 36 只+专业发布会面光/切割灯/激光 200 台+8 机位 4K 直播转播系统（含车拍机位与移动图传）+多平台同步推流', flagship: '剧院级 L-ISA 声场系统+全数控灯架矩阵 320 台+电影级 10 讯道转播（含车载摇臂与 FPV 穿越机拍摄）+云端导播多码率分发' },
      note: '车拍与穿越机拍摄须提前完成空域与场地安全审批'
    },
    {
      id: 'b4', category: '创意内容与传播投放', weights: { lean: 14.5, standard: 11.5, flagship: 9.5 }, priority: PRIORITY_P1,
      basis: { lean: '新车上市主视觉、产品卖点短视频 12 条、精准潜客信息流投放与本地汽车垂直媒体导购稿，线索 CPL 目标 120–180 元', standard: '新车 TVC 精剪与上市主题片、12 位车评人深度试驾内容共创、汽车垂媒（懂车帝/汽车之家）+抖音/小红书效果投放与搜索拦截', flagship: '国际制作团队新车上市大片、AR 云试驾互动小程序、头部汽车 KOL 矩阵全网首发评测与城市商圈户外巨幕投放' },
      note: '效果投放按有效试驾预约线索 CPL 阶梯结算'
    },
    {
      id: 'b5', category: '嘉宾与车主邀请接待', weights: { lean: 7.5, standard: 8.5, flagship: 10.5 }, priority: PRIORITY_P1,
      basis: { lean: '核心媒体与行业嘉宾差旅补贴 40 人×0.6 万元、车主社群领袖邀约礼遇 60 人×0.15 万元', standard: '行业专家与头部车评人邀约 25 人×1.2 万元、车主代表跨城差旅补贴 120 人×0.2 万元、高管与特邀嘉宾礼宾接待', flagship: '国际设计大师/行业领袖特邀演讲 20 人×2 万元、全国车主社群领袖 200 人跨城礼遇及专属接机礼宾车队' },
      note: '嘉宾均为拟邀方向示意，非确认出席'
    },
    {
      id: 'b6', category: '车主露营与市集搭建', weights: { lean: 8.5, standard: 10.0, flagship: 10.5 }, priority: PRIORITY_P1,
      basis: { lean: '车主改装展位 24 个标准摊位、露营天幕与休闲桌椅 30 组、充换电科普展具基础搭建', standard: '车主改装与后备箱市集 36 个主题展位、精致露营生活区 800㎡（含防雨防风电系设备）、智能座舱沉浸体验舱 4 座与亲子互动区', flagship: '全国旗舰改装俱乐部巡展特装区、城市露营嘉年华实景街区（含户外厨房/星空影院）与全套可复用模块化展具资产' },
      note: '户外帐篷及天幕须满足抗风等级与阻燃等级 B1 要求'
    },
    {
      id: 'b7', category: '演艺与无人机灯光秀', weights: { lean: 5.0, standard: 8.5, flagship: 11.5 }, priority: PRIORITY_P2,
      basis: { lean: '本地人气乐队 2 组演出+基础灯光秀编程，不含大型无人机编队，版权打包约 25 万元', standard: '知名乐队现场助阵 45 分钟+500 架次无人机夜空编队灯光秀（呈现新车轮廓与品牌标识图形）+电音派对，含演出报批与音乐版权', flagship: '当红实力歌手/顶流乐队压轴+1200 架次高精度无人机星空编队+汽车光影全息投影秀与冷焰火安全特效（报批后执行）' },
      note: '无人机飞行须提前完成民航 UOM 平台实名登记与空域申请'
    },
    {
      id: 'b8', category: '酒店餐饮与交通接驳', weights: { lean: 6.5, standard: 6.5, flagship: 5.5 }, priority: PRIORITY_P0,
      basis: { lean: '协议酒店 220 间夜（均价 600 元）+接驳巴士 16 班次+车主午餐与茶歇补给 900 份', standard: '协议酒店 320 间夜（均价 680 元）+机场高铁站与场馆循环接驳车 28 班次+嘉宾欢迎晚宴+茶歇及全员餐饮保障 2600 人次', flagship: '高星酒店 450 间夜+跨城车主专列接驳与专属礼宾巴士+户外星空晚宴与精致露营餐饮定制服务' },
      note: '试驾后饮酒零容忍，晚宴酒类与试驾动线物理分离'
    },
    {
      id: 'b9', category: '试驾安全保险与医护', weights: { lean: 6.5, standard: 5.0, flagship: 4.5 }, priority: PRIORITY_P0,
      basis: { lean: '试驾公众责任险与驾乘意外险（保额 100 万/人）、防撞水马与缓冲轮胎墙、驻场救护车 2 台与急救医护 6 人', standard: '试驾专项三者险（1000 万）+驾乘人身意外险（150 万/人）+车辆财产险、赛道级防撞护栏与缓冲区、三方医疗急救站（含骨科救援设备）与救护车 3 台', flagship: '国际顶级赛事级保险方案+赛道安全车开道引导+医疗救援直升机备勤协议（备选）与高压电池事故专项处置消防组' },
      note: '所有试驾人员须持有效驾照满 1 年并签署安全告知书'
    },
    {
      id: 'b10', category: '报批安保与保险', weights: { lean: 6.5, standard: 5.5, flagship: 4.5 }, priority: PRIORITY_P0,
      basis: { lean: '持证安保 120 人、安检门 6 通道、基础消防器材与大型群众性活动安全许可报批服务', standard: '持证安保 180 人（含人车分流岗与夜巡组）、X 光安检机与安检门 10 通道、微型消防站与电池热失控应急沙箱、公众责任险（保额 5000 万）', flagship: '智慧安防指挥平台与热力图预警系统+安保 240 人+专业排爆与应急救援队驻场+活动取消险与公众责任综合险' },
      note: '重点布防电池充电区与新车揭幕现场消防隐患'
    },
    {
      id: 'b11', category: '渠道与经销商激励物料', weights: { lean: 4.5, standard: 5.0, flagship: 5.0 }, priority: PRIORITY_P2,
      basis: { lean: '经销商战报物料、试驾预约二维码立牌、销售话术培训手册与基础下订礼 300 份', standard: '全国核心经销商战前动员会物料、专属销售战力排行榜大屏、现场下订专属礼遇包（充电桩权益券/精品礼包）500 套与渠道物料包', flagship: '经销商城市 PK 赛千万级流量赋能包、车主推荐官专属定制勋章与高端交车礼盒 800 套、全域数字展厅联动营销物料' },
      note: '下订权益以品牌官方 App 锁单规则为准，杜绝线下私自承诺'
    },
    {
      id: 'b12', category: '项目管理与应急预备金', weights: { lean: 9.0, standard: 4.5, flagship: 1.5 }, priority: PRIORITY_P0,
      basis: { lean: '项目全周期 PMO 统筹执行（含试驾安全总监）、场地复原费与不可预见应急预备金（含天气延期备用金池）', standard: '专业汽车发布会 PMO 团队、第三方车辆工程安全监理与消防评估、场地保洁复原与应急机动预备金池', flagship: '全要素数字孪生排演与高规格 PMO 监理体系、驻场应急工程抢修组与足额应急机动预备金' },
      note: '恶劣天气改期备用金优先保障已购车票车主权益'
    }
  ];

  function buildBudget(brief, tier) {
    const b = brief || {};
    const useTier = BUDGET_TIERS.indexOf(tier) !== -1 ? tier : 'standard';
    const isAuto = isAutoIndustry(b.industry, b.rawText, b.title);
    const defs = isAuto ? AUTO_BUDGET_DEFS : OFFICIAL_BUDGET_DEFS;
    const rawTotal = toNum(b.budgetTotalWan, isAuto ? 800 : 2000);
    const safeTotalWan = Math.max(0, rawTotal);
    const totalTicks = Math.round(safeTotalWan * 10);
    const weights = defs.map(function (d) { return d.weights[useTier]; });
    const alloc = allocateAmountAndPct(weights, totalTicks, true);
    const items = defs.map(function (d, i) {
      return {
        id: d.id,
        category: d.category,
        amountWan: alloc.amounts[i],
        pct: alloc.pcts[i],
        unitBasis: d.basis[useTier],
        priority: d.priority,
        note: d.note
      };
    });
    const overrunRule = '总支出承诺额触及预算 ' + '92% 触发黄色预警（冻结 P2 新增采购并启动三方比价复核）、95% 触发橙色预警（冻结一切非 P0 变更申请与新增供应商合同）；任何动用应急预备金的单项支出超过 5 万元或预备金池使用超过 50%，须客户负责人与项目总控双签书面审批；单项分包超中标价 10% 自动触发熔断重议，严禁先执行后补签。';
    const priorityAdvice = useTier === 'lean'
      ? '精简配置策略：刚性守住安全报批、基础音响灯光与网络专线（P0 项足额保障）；主动压缩重装饰舞美、高价明星商演与非核心嘉宾超配接待；把腾出的资金投向精准信息流与站内效果传播（提高线上获客与招商曝光性价比），外围展位采用可复用模块化型材。'
      : (useTier === 'flagship'
        ? '旗舰配置策略：聚焦品牌峰值声量与行业标杆地位，重点加码主舞台机械硬体与沉浸多媒体大片、明星级/头部艺人压轴演艺、国际级视觉创意与多机位电影级直播制作；同步升级 VIP 礼宾与高星接待规格，P0 安全保障按更高冗余配置执行，P2 升级项必须与赞助回款绑定解锁。'
        : '标准配置策略（推荐基准）：均衡兼顾现场观演震撼度、直播传播品质与商业转化效率；P0 安全与核心制播足额锁定预算，P1 舞美与市集保障高品质交付，P2 演艺与体验升级实行「基础保底 + 招商超额部分解锁加码」的弹性机制，确保 92%/95% 预算红线前可控调优。');

    return {
      tier: useTier,
      totalWan: totalTicks / 10,
      items: items,
      priorityAdvice: priorityAdvice,
      overrunRule: overrunRule
    };
  }

  function rebalanceBudget(items, targetTotalWan, changedId) {
    const list = Array.isArray(items) ? items.map(function (it) { return Object.assign({}, it); }) : [];
    const n = list.length;
    if (n === 0) return [];
    const rawTarget = toNum(targetTotalWan, 0);
    const targetWan = Math.max(0, Math.round(rawTarget * 10) / 10);
    const totalTicks = Math.round(targetWan * 10);
    const sanitize = function (v) {
      const num = toNum(v, 0);
      if (!Number.isFinite(num) || num < 0) return 0;
      return Math.round(num * 10) / 10;
    };
    list.forEach(function (it) { it.amountWan = sanitize(it.amountWan); });

    let resultTicks = new Array(n).fill(0);
    const changedIdx = changedId !== undefined && changedId !== null
      ? list.findIndex(function (it) { return it.id === changedId; })
      : -1;

    if (changedIdx !== -1) {
      let lockedTicks = Math.round(list[changedIdx].amountWan * 10);
      if (!Number.isFinite(lockedTicks) || lockedTicks < 0) lockedTicks = 0;
      if (lockedTicks > totalTicks) lockedTicks = totalTicks;
      resultTicks[changedIdx] = lockedTicks;
      const remainTicks = totalTicks - lockedTicks;
      const otherIdx = [];
      const otherWeights = [];
      list.forEach(function (it, i) {
        if (i !== changedIdx) {
          otherIdx.push(i);
          otherWeights.push(it.amountWan > 0 ? it.amountWan : 0);
        }
      });
      const otherTicks = largestRemainder(otherWeights, remainTicks);
      otherIdx.forEach(function (idx, k) { resultTicks[idx] = otherTicks[k]; });
      list[changedIdx].amountWan = resultTicks[changedIdx] / 10;
    } else {
      resultTicks = largestRemainder(list.map(function (it) { return it.amountWan; }), totalTicks);
    }

    const amounts = ticksToExactAmounts(resultTicks, targetWan, changedIdx !== -1 ? changedIdx : -1);
    const finalTicks = amounts.map(function (a) { return Math.round(a * 10); });
    const pctTicks = largestRemainder(finalTicks, 1000);
    const pcts = exactPctArray(pctTicks);
    list.forEach(function (it, i) {
      it.amountWan = amounts[i];
      it.pct = pcts[i];
    });
    return list;
  }

  function validateBudget(items, targetTotalWan) {
    const errors = [];
    const list = Array.isArray(items) ? items : [];
    if (!list.length) errors.push('预算分项为空');
    let sumTicks = 0;
    let pctSumTicks = 0;
    const targetTicks = Math.round(Math.max(0, toNum(targetTotalWan, 0)) * 10);
    list.forEach(function (it, i) {
      const a = toNum(it && it.amountWan, NaN);
      const p = toNum(it && it.pct, NaN);
      if (!Number.isFinite(a) || a < 0) errors.push('第 ' + (i + 1) + ' 项金额非法或为负数');
      else {
        const t = Math.round(a * 10);
        if (Math.abs(a * 10 - t) > 1e-6) errors.push('分项「' + (it.category || it.id) + '」金额未按 0.1 万元粒度取值');
        sumTicks += t;
      }
      if (!Number.isFinite(p) || p < 0) errors.push('第 ' + (i + 1) + ' 项占比非法');
      else {
        pctSumTicks += Math.round(p * 10);
        if (targetTicks > 0 && Number.isFinite(a)) {
          const expectedPct = Math.round((a / (targetTicks / 10)) * 1000) / 10;
          if (Math.abs(p - expectedPct) > 0.2) {
            errors.push('分项「' + (it.category || it.id) + '」占比 ' + p + '% 与金额占比偏差过大');
          }
        }
      }
    });
    if (sumTicks !== targetTicks) {
      errors.push('预算分项合计 ' + (sumTicks / 10) + ' 万元与目标总预算 ' + (targetTicks / 10) + ' 万元不一致');
    }
    if (pctSumTicks !== 1000 && targetTicks >= 0) {
      errors.push('预算占比合计 ' + (pctSumTicks / 10) + '% 不等于 100.0%');
    }
    return {
      ok: errors.length === 0,
      sumWan: sumTicks / 10,
      pctSum: round1(pctSumTicks / 10),
      errors: errors
    };
  }

  // ── 时间工具与 Rundown ─────────────────────────────────────────────────────
  function timeToMin(timeStr) {
    if (typeof timeStr !== 'string') return NaN;
    const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return NaN;
    const h = Number(m[1]);
    const mm = Number(m[2]);
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return NaN;
    return h * 60 + mm;
  }

  function minToTime(mins) {
    const m = Math.round(toNum(mins, 0));
    const norm = ((m % 1440) + 1440) % 1440;
    return pad2(Math.floor(norm / 60)) + ':' + pad2(norm % 60);
  }

  function validateRundown(r) {
    const errors = [];
    const obj = r && typeof r === 'object' ? r : {};
    const items = Array.isArray(obj.items) ? obj.items : [];
    const declaredTotal = toNum(obj.totalMinutes, NaN);
    if (!items.length) errors.push('Rundown 环节为空');
    let sumMinutes = 0;
    let prevEnd = null;
    const startMin = timeToMin(obj.startTime);
    const endMin = timeToMin(obj.endTime);
    if (!Number.isFinite(startMin)) errors.push('startTime 不是合法 HH:MM');
    if (!Number.isFinite(endMin)) errors.push('endTime 不是合法 HH:MM');
    items.forEach(function (it, i) {
      const s = timeToMin(it && it.start);
      const e = timeToMin(it && it.end);
      const m = toNum(it && it.minutes, NaN);
      if (!Number.isFinite(s)) errors.push('第 ' + (i + 1) + ' 环节 start 格式非法');
      if (!Number.isFinite(e)) errors.push('第 ' + (i + 1) + ' 环节 end 格式非法');
      if (Number.isFinite(s) && Number.isFinite(e)) {
        if (e - s <= 0) errors.push('第 ' + (i + 1) + ' 环节时长非正数');
        if (m !== e - s) errors.push('第 ' + (i + 1) + ' 环节 minutes 与首尾时间差不一致');
        sumMinutes += (e - s);
        if (prevEnd !== null && s !== prevEnd) {
          errors.push('第 ' + (i + 1) + ' 环节与上一环节不连续（存在断档或重叠）');
        }
      }
      prevEnd = Number.isFinite(e) ? e : prevEnd;
      if (!it || !it.segment || !it.content || !it.owner || !it.screenAv || !it.material) {
        errors.push('第 ' + (i + 1) + ' 环节缺少 segment/content/owner/screenAv/material 必填字段');
      }
    });
    if (items.length && Number.isFinite(startMin) && items[0].start && timeToMin(items[0].start) !== startMin) {
      errors.push('首环节开始时间与 startTime 不一致');
    }
    if (items.length && Number.isFinite(endMin) && items[items.length - 1].end && timeToMin(items[items.length - 1].end) !== endMin) {
      errors.push('末环节结束时间与 endTime 不一致');
    }
    if (Number.isFinite(declaredTotal) && sumMinutes !== declaredTotal) {
      errors.push('时长合计 ' + sumMinutes + ' 与声明 totalMinutes=' + declaredTotal + ' 不一致');
    }
    if (Number.isFinite(startMin) && Number.isFinite(endMin) && endMin - startMin !== sumMinutes) {
      errors.push('总起止跨度与环节分钟之和不相等');
    }
    return { ok: errors.length === 0, sumMinutes: sumMinutes, errors: errors };
  }

  function buildRundown(brief, directionId) {
    const b = brief || {};
    const did = String(directionId || (b.industry ? '' : '')).toLowerCase();
    if (isAutoIndustry(b.industry, b.rawText, b.title)) {
      const autoSchemes = {
        light: {
          start: 14 * 60, end: 17 * 60,
          label: '驭光而行业·智启新程（午后科技上市发布场）',
          segs: [
            ['智电序章·光影迎宾开场秀', '激光刻线勾勒新车腰线与电池底盘轮廓，现场弦乐四重奏与电子音效融合，场内灯光由深蓝渐变为极光青，主持人与智能车机语音助手「跨次元对话」引出本场主题。', '演艺统筹/导演组', '主屏播放激光扫描线三维建模动画，副屏同步电机扭矩曲线数据流', '激光灯 24 台、电提琴 6 把、发光迎宾立牌', '全景缓推+激光轨迹特写，开场 30 秒强视觉抓留存', 'stage-overview'],
            ['主持开场与到场合影高光时刻', '双主持人登台致欢迎辞，介绍到场车主代表、媒体嘉宾与生态伙伴；大屏实时连线场外试驾体验区实时画面，播报现场锁单与签到热度（仅播实时真实数字）。', '主持人/客户负责人', '主持手卡提词器上屏、三地连线画中画模板', '无线手持麦 4 支、题词器 2 套', '双机位交叉+远程连线信号预监切换', 'kv-main'],
            ['品牌新能源战略与时代洞察发布', '品牌高管登台发布年度新能源战略与智能化路线图，围绕三电安全、城市智驾与补能网络三大支柱展开，公布未来 12 个月用户权益升级计划。', '品牌战略部/嘉宾统筹', '演讲 PPT 定制宽屏版、激光翻页器双备份、提词器全文', '头戴麦 2 支、演讲台鲜花与计时器', '主机位中景+大屏 PPT 信号直切干净流', 'collateral-kit'],
            ['新车核心产品力与技术解密', '首席工程师与产品专家搭档登台，通过底盘透视动画拆解车身扭转刚度、800V 高压快充与热失控防护测试数据，现场大屏播放第三方碰撞测试纪实片段。', '产品技术部/工程团队', '3D 爆炸图动画、底盘透视特效视频、实验原始素材授权书', '领夹麦 2 支、激光笔、实物电池包剖面模型（静态）', '讲解人特写与屏幕动画上下分屏合成', 'creator-experience'],
            ['新车揭幕仪式：驭光登场高光时刻', '全场灯光暗场，倒计时 10 秒观众手机闪光灯互动，机械旋转升降台破幕而出，新车在激光雨幕与干冰薄雾中驶出至舞台中心点，设计师与车主代表共同揭幕车衣。', '上市发布导演组/舞台机械组', '定制新车登场 3D 渲染大片、车灯律动同步灯控 Cue 表', '液压旋转升降台、低烟干冰机 4 台、定制揭幕车衣', '摇臂大全景拉镜头+车头特写推轨，多角度同步切', 'stage-overview'],
            ['首批车主交付与荣誉车主授勋', '邀请 12 位首批盲订车主与 6 位十年老友级社群代表登台，由高管亲手交付定制钥匙盒并颁发「品牌共创荣誉车主」徽章，大屏滚动真实车主故事海报墙。', '用户运营部/客户关系部', '车主名字与车型定制动态字幕、授勋纪念短片', '定制钥匙礼盒 12 套、金属徽章、合影手牌', '斯坦尼康穿行抓拍表情+合影固定全景', 'stage-award'],
            ['媒体与车主证言快剪访谈', '主持人邀请 3 位汽车行业观察家与 3 位真实车主（涵盖通勤、长途自驾、家庭出行场景）展开 6 分钟快问快答，大屏同步播放内测期真实路测混剪。', '公关传播部/内容导演', '路测纪实混剪 VCR、访谈字幕条模板', '双人访谈沙发、无线手持麦 6 支', '五机位圆桌切换，竖屏专属机位同步构图', 'salon-meetup'],
            ['深度试驾体验官权益与车友福利揭晓', '现场发布「百城千场深度试驾」专属权益包、老带新双向积分加码与限时锁单礼遇；大屏演示扫码预约 48 小时深度试驾流程，公布当日下订抽奖权益池。', '销售运营部/电商团队', '权益倒计时动态页、官方 App 预约流程演示视频', '扫码立牌（不含外链文字压图）、奖品展示车模', '大屏权益特写+台下观众扫码全景反打', 'brand-booth'],
            ['都市新声·乐队活力现场', '知名独立摇滚乐队与车主音乐社群达人联合演绎 3 首曲目，曲目编排由热血开场转入温情城市叙事，外场露营市集同步开放夜间氛围灯。', '演艺统筹/音响组', '乐队定制 VJ 视觉、歌词提词器', '电声乐队全套乐器、鼓盾、耳返 8 套', '全景+主唱特写+乐手摇臂俯拍+观众挥舞荧光棒反打', 'stage-award'],
            ['上市价格与全系配置正式公布', '品牌 CEO 压轴登台，在大屏逐一揭晓各版本官方指导价、限时上市权益与金融方案，现场连线全国 20 个核心城市经销门店同步见证价格点亮。', '销售公司/总经理室', '价格揭晓三维字效、全国门店连线分屏系统', '头戴麦 2 支、掌声伴奏音效', 'CEO 表情特写+价格定格大图 8 秒长停留供媒体抓拍', 'kv-main'],
            ['大合影、媒体专访与自由品鉴启动', '全场嘉宾齐喊主题口号完成大合影，主持人宣布新车内外饰自由品鉴、预约试驾接驳与媒体群访正式开启，直播镜头转入内场探车慢直播。', '现场统筹/媒体中心', '谢幕主视觉 KV 定格、慢直播角标包装', '合影阶梯、引导手举牌、采访背景板', '全场合影广角+转场探车主播第一视角', 'market-overview']
          ],
          durations: [12, 8, 15, 15, 12, 14, 12, 12, 18, 14, 28]
        },
        wild: {
          start: 15 * 60, end: 18 * 60,
          label: '旷野玩家·日落户外上市派对场',
          segs: [
            ['旷野鼓点与越野机车开场巡游', '硬派机车方阵绕外场指定安全路线缓速巡游入场， indigenous 打击乐团与电子乐手在日落主舞台合奏开场，点燃户外自由氛围。', '演艺统筹/安全总监', '户外巨幕播放无人区穿越大片，实时车速限制提示图标', '机车 8 台（低速引导车带队）、非洲鼓 12 面、音响线阵', '无人机高空跟拍车队+地面低机位扬尘特写（隔离区外）', 'stage-overview'],
            ['露营派对主持开场与社群集结', '主持人身着户外机能风登台，介绍全国 12 个城市车友会旗帜入场仪式，大屏点亮全国车主营地地图。', '主持人/车友会运营', '全国车友会地图点亮动画、营地连线窗口', '无线麦 4 支、12 面定制车友会旗', '大旗挥舞全景+主持人近景', 'kv-main'],
            ['户外生活方式品牌主张发布', '品牌副总裁阐述新车「城市通勤 + 周末旷野」双场景定位，发布官方户外生态改装套件与露营联名装备计划。', '品牌市场部', '场景大片轮播、改装套件 3D 拆解图', '领夹麦 2 支、翻页器', '人物中景+改装爆炸图特效切', 'creator-experience'],
            ['硬核通过性与补能实测发布', '工程师团队公布高温/高原/非铺装路面实测成绩与对外放电实测数据，现场展示 6kW 外放电同时驱动咖啡机与投影设备。', '产品工程部', '极端环境实测纪录片、外放电功率实时监测界面', '实物外放电演示台（专业电工值守）', '特写演示台功率表（纯数字仪表画面）', 'brand-booth'],
            ['新车荒野实景驶出揭幕', '背景幕布化作峡谷投影，新车从搭建的仿真岩石坡道稳稳驶出，伴随车灯呼吸与投影 mapping 车身高光勾勒完成揭幕。', '导演组/舞台工程', '岩石坡道 projection mapping 影片', '定制仿真岩石坡道、车载激光投影灯', '大摇臂俯冲+车头低角度英雄视角', 'stage-overview'],
            ['百位车主星光授勋礼', '颁发「年度探索家」「最美改装创意」「社群热心领航员」三大荣誉，邀请获奖车主家庭登台合影并获定制车顶行李箱礼遇。', '用户运营部', '奖项定制包装与车主全家福照片墙', '奖杯 30 座、车顶行李箱展示模型', '颁奖固定机位+获奖感言特写', 'stage-award'],
            ['车主荒野故事会：三代同车', '邀请一组老车主家庭与新车主情侣同台，分享真实长途自驾故事与车内空间百变玩法，现场演示后排座椅一键成床模式。', '内容策划组', '家庭旅行 Vlog 混剪、车内空间动图演示', '访谈休闲露营椅 3 把、无线麦 4 支', '温暖侧光中景+家庭互动近景', 'salon-meetup'],
            ['试驾挑战赛擂台与露营权益', '公布当天上午「自动泊车挑战赛」民间高手榜单，现场邀请 3 位观众参与模拟器趣味比拼，送出深度试驾体验券与露营季卡。', '试驾运营部', '排行榜实时滚动图、模拟器第一视角画面', '驾驶模拟器 2 台、计时牌', '模拟器画面与观众表情画中画', 'fan-checkin'],
            ['日落电音与乐队跨界派对', '人气电子音乐制作人与民谣乐队跨界演出，配合露营区篝火灯光（冷光仿真篝火）打造松弛社交氛围。', '演艺统筹', '迷幻几何 VJ 视觉、频闪节奏控制程序', 'DJ 台、打击垫、无线麦 4 支', '大全景激光矩阵+舞台中央俯冲镜头', 'stage-award'],
            ['上市价格权益与全国盲订转大定发布', '公布价格与限时权益，全国渠道战报连线，现场大屏实时滚动官方 App 锁单喜报（脱敏手机号）。', '销售运营部', '价格发布动效、全国战报热力地图', '提词器、无线麦 2 支', '价格页定帧+连线矩阵切换', 'kv-main'],
            ['篝火荧光音乐会与夜间试驾开放', '全场开启露营灯海合唱，随后转入夜间灯光试驾预约通道（仅限专业教练陪驾的封闭灯光科目），发布媒体明日试驾安排。', '现场统筹/安全组', '闭幕视觉海报、夜间试驾安全须知动画', '手持荧光棒 800 支、安全导览牌', '灯海大全景缓升+安全提示字幕叠底', 'market-overview']
          ],
          durations: [12, 8, 15, 15, 14, 16, 14, 12, 20, 12, 32]
        },
        city: {
          start: 19 * 60, end: 21 * 60 + 40,
          label: '智电星河·城市夜光盛典场',
          segs: [
            ['城市光影无人机倒计时序曲', '场馆外 500 架无人机在城市夜空编队演绎城市天际线与电能流线，场馆内大屏同步直播航拍画面并完成倒计时转场，灯光骤亮开启盛典。', '导演组/无人机技术团队', '无人机编队实时图传画面、三维粒子倒计时视频', '内场激光灯 16 台、震撼低频音效', '航拍夜景与内场观众抬头反应无缝转场', 'stage-overview'],
            ['主持开场与城市智行宣言', '主持人与虚拟数字人「小智」同台开场，介绍活动「科技蓝 × 城市夜光」美学主线与今晚三大核心发布看点。', '主持人/虚拟人技术组', '虚拟人实时渲染画面、主持人 AR 互动包装', '无线麦 2 支、动捕渲染工作站（双机热备）', '主持人与虚拟人同框中景', 'kv-main'],
            ['品牌战略与智能化蓝图发布', '品牌掌门人发表 15 分钟主题演讲，发布下一代智能座舱大模型与全域智驾升级计划，强调「科技为人」的品牌温度。', '品牌战略部', '战略发布主视觉 PPT、数据对比动态图表', '头戴麦 2 支、演讲台', '稳定中景推近+侧屏人物特写', 'creator-experience'],
            ['都市智驾场景实测 VCR 与讲解', '播放早晚高峰城市领航辅助实测一镜到底视频，产品经理同步讲解 AEB 主动安全边界与泊车代驾功能，坚守合规宣传口径（不宣称自动驾驶）。', '智驾产品部/公关部', '城市 NOA 路测实拍 VCR（带合规角标）', '提词器、翻页器', '实拍路面视角与工程师讲解分屏', 'creator-experience'],
            ['未来座舱全息互动亮相', '全黑空间内裸眼 3D 光幕显现座舱三维线框，实体新车旋转载入光幕中心，嘉宾在副驾屏幕直接体验生成式 AI 交互。', '发布导演组/舞美技术', '全息纱幕投影内容、座舱交互演示 DEMO', '全息纱幕、旋转车台、激光投影机 4 台', '正面透视主镜头+观众侧角度穿透效果镜头', 'stage-overview'],
            ['先锋车主之夜荣誉盛典', '颁发「智能科技先锋奖」「绿色里程贡献奖」「城市车友会卓越组织奖」等 6 项车主与生态荣誉，每轮穿插获奖车主 30 秒感言。', '用户运营部/公关部', '6 套紫金科技风颁奖包装、荣誉获奖 VCR', '水晶星环奖杯 36 座、颁奖托盘', '颁奖动线跟拍+大屏姓名展示同屏', 'stage-award'],
            ['城市媒体与跨界嘉宾圆桌派', '邀请城市设计学者、科技媒体主编与女性车主代表共话「智能电动车如何重塑城市生活半径」，输出金句观点卡供社交二次传播。', '公关传播部/圆桌导演', '圆桌议题提示大屏、嘉宾金句实时弹幕墙（审核后）', '高脚吧台椅 5 把、无线手持麦 5 支', '五人全景+发言者特写游机抓拍', 'salon-meetup'],
            ['城市夜巡试驾与限定礼遇发布', '发布「城市 48 小时深度试驾计划」与夜间商圈快闪试驾点位图，宣布上市限时金融贴息方案与老车主置换补贴升级政策。', '销售运营部', '城市试驾地图点亮动画、置换补贴计算器演示', '竖屏二维码展示屏（现场屏幕专用无压字）', '地图大屏俯拍视角+观众互动反打', 'market-overview'],
            ['未来电音与弦乐跨界大秀', '交响乐团弦乐组与未来感电音 DJ 跨界合作，配合激光矩阵与光影地屏带来 18 分钟高潮演出，将现场气氛推至顶点。', '演艺统筹/音乐总监', '定制电子交响 VJ 视觉、激光灯控编程', '电提琴 4 把、大提琴 2 把、DJ 台、激光矩阵', '激光全景+乐手高速快门质感镜头', 'stage-award'],
            ['新车价格重磅揭晓与千台交付启动', '在全场倒计时声中揭晓正式售价与首发限量版专属编号权益，大屏开启首批千台集中交付仪式灯光联动，连线交付中心现场。', '品牌总经理室/销售公司', '价格揭晓震撼音效与字效、交付中心实时连线', '无线麦 2 支、冷焰火机 4 台（室内安全认证款）', 'CEO 揭晓特写+新车舞台慢推+连线画面切换', 'kv-main'],
            ['压轴灯光音乐秀与媒体专访夜宴', '新车列阵环绕主舞台外环形成灯光秀车阵，全场大合影后，主持人引导媒体前往专访间与 VIP 品鉴晚宴，线上直播进入沉浸式夜巡试驾环节。', '现场统筹/媒体中心', '品牌主题曲伴奏、直播结束转场包装', '导视灯牌、媒体专访背景板', '车阵航拍大全景+闭幕拉远镜头', 'market-overview']
          ],
          durations: [10, 8, 14, 14, 14, 20, 16, 12, 18, 14, 20]
        }
      };
      const key = did.indexOf('wild') !== -1 || did.indexOf('outdoor') !== -1 ? 'wild'
        : (did.indexOf('city') !== -1 || did.indexOf('roam') !== -1 ? 'city' : 'light');
      const sc = autoSchemes[key];
      return assembleRundown(sc.start, sc.end, sc.segs, sc.durations, key === 'city' ? 'city-roam' : (key === 'wild' ? 'wild-players' : 'aurora-drive'), sc.label);
    }

    // 官方互联网平台 3 方向：均严格 16 环节
    const officialSchemes = {
      galaxy: {
        start: 19 * 60, end: 22 * 60,
        label: '星河共鸣计划（19:00–22:00 夜间主盛典场）',
        segs: [
          ['星河长卷·沉浸式光影开场秀', '360° 环幕点亮深空星云粒子，激光与数控星环 truss 联动勾勒创作者星轨，弦乐与电音融合演奏定制开场曲，大屏浮现 12 大内容赛道年度符号。', '总导演组/视觉制作组', '90 秒定制裸眼 3D 开场 CG、环幕星轨粒子渲染程序、灯控时间码 Cue 表', '数控升降星环 3 组、激光灯 12 台、弦乐 12 人、发光指挥棒道具', '1 号全景缓推+3 号摇臂俯冲+7 号竖屏竖构图直出，前 30 秒强钩子留人', 'stage-overview'],
          ['主持群星开场与年度关键词揭晓', '人气主持搭档与 4 位不同垂类头部博主共同登台，以「热爱/突破/陪伴」三个关键词开启盛典；大屏实时展示线上直播间弹幕星图（过滤审核后呈现）。', '主持人团队/导演组', '主持人提词全文、年度关键词动效字卡、实时弹幕审核大屏', '定制手卡 6 套、无线手持麦 6 支、升降主持台', '双机位正反打+弹幕星图同屏包装', 'kv-main'],
          ['平台年度生态数据与战略白皮书发布', '平台创始人/CEO 登台发布年度创作者生态白皮书核心数据：活跃创作者增长、垂类内容消费时长、商业变现规模与下一年度创作者扶持「星河计划 2.0」。', '平台战略部/公关部', '生态数据白皮书 PPT 宽屏定制版、数据增长动态可视化图表', '头戴麦 2 支、讲台内嵌翻页屏、激光翻页器（双备份）', '演讲者胸上景+左侧数据屏画中画，数据页定帧供媒体截图', 'creator-experience'],
          ['年度主题微纪录片《追光的人》首映', '首映 6 分钟年度纪录短片，跟拍 4 位普通创作者从卧室剪辑台走向行业舞台的真实历程；片尾灯光亮起，纪录短片主角惊喜现身舞台中央与观众见面。', '内容纪录片组/导演组', '6 分钟纪录短片成片（4K ProRes 母版+备播 U 盘）、现场追光 cue 点表', '面光追光灯 2 台、干冰薄雾机 2 台、手持麦 4 支', '全场暗场静播（仅保留 5 号特写备机）+片尾惊喜出场跟拍', 'stage-overview'],
          ['第一篇章荣誉：年度现象级与新锐突破大奖', '颁发「年度现象级创作者大奖」「年度突破成长博主」「年度新锐黑马创作者」3 项重磅荣誉，每位获奖者发表 60 秒真情实感获奖感言。', '颁奖导演组/礼仪组', '3 套星耀主题颁奖包装、获奖者高光作品混剪 VCR 3 支', '定制星形水晶金奖杯 12 座、颁奖托盘与手套、阶梯合影站位贴', '3 号摇臂横移跟拍上台+5 号特写抓获奖反应+大屏 VCR 同步切', 'stage-award'],
          ['跨界舞台：国风×电子沉浸式歌舞秀', '国风舞蹈家与电子音乐制作人、平台舞蹈区头部博主共创 8 分钟跨界舞台，融合水袖舞、全息水墨粒子与电子 Drop 段落，展现平台多元审美碰撞。', '演艺统筹/舞蹈编导', '定制编曲分轨工程文件、水墨粒子互动视觉（红外动捕触发）', '水墨全息纱幕、干冰机 4 台、古风定制舞美道具伞 16 把', '斯坦尼康穿场运镜+顶拍水墨地面互动+大全景定格', 'stage-overview'],
          ['第二篇章荣誉：年度内容匠心与垂类标杆奖', '颁发「年度内容匠心奖」「年度知识普惠先锋奖」「年度美好生活的提案者」3 项垂类大奖，由平台内容负责人与品牌代表共同颁奖。', '颁奖导演组/公关部', '颁奖词字幕条模板、评委推荐语短片', '星形水晶奖杯 24 座、嘉宾证与颁奖嘉宾胸花', '正机位稳定记录+获奖人下台通道游机采访 30 秒', 'stage-award'],
          ['头部博主创作方法论 TED 式演讲', '2 位横跨剧情与科普赛道的现象级博主带来每人 7 分钟干货演讲，分享爆款内容背后的用户洞察、长期主义与商业变现平衡之道。', '内容策划组/博主运营组', '演讲者定制 Keynote 宽屏版（16:9 延展双屏适配）、提词器手稿', '头戴麦 2 支、高脚演讲凳、定时器返送屏', '近景人物特写为主，避免频繁切镜干扰演讲沉浸感', 'collateral-kit'],
          ['粉丝共创时刻：万人星光大合唱与心愿连麦', '大屏播放由 500 位粉丝团代表提前录制混剪的「给博主的一句话」应援视频；现场抽取 3 位粉丝通过现场大屏与后台连麦间博主完成跨屏对话并合唱副歌。', '粉丝运营组/导播组', '粉丝应援混剪 VCR（含审片字幕版）、连麦通话信号矩阵切换器', '粉丝应援荧光棒 2000 支（场控分区变色）、连麦专用麦克风 3 套', '观众灯海大摇臂俯拍+粉丝反打镜头+博主感动特写（直播爆点）', 'fan-checkin'],
          ['第三篇章荣誉：年度商业共创与年度影响力人物', '颁发「年度品牌商业共创大奖」「年度平台影响力人物大奖」2 项压轴荣誉；邀请获奖代表与品牌客户共同点亮「年度星图」启动装置。', '商业化部/颁奖导演组', '商业共创案例数据短片、星图点亮联动程序', '定制水晶金属复合奖杯 12 座、发光启动星柱 5 座', '启动装置俯拍特写+全场灯阵联动大全景', 'stage-award'],
          ['品牌战略签约仪式与下一年度片单发布', '平台商业化负责人与 3 家年度首席/钻石级拟签约品牌代表登台完成战略框架合作签约（以实际意向为准）；随后发布下一年度 S+ 级内容片单与创作者招募令。', '商业化部/法务合规组', '签约卷轴背景页、S+ 片单概念预告片 90 秒', '签约桌 2 张、定制签约本与签字笔、签约台花', '签约握手特写（预留媒体摄影干）+片单大屏直切', 'vip-lounge'],
          ['星河终章：群星共创大合唱与谢幕', '全体获奖博主、表演嘉宾与主持人共同唱响盛典定制主题曲《同一片星海》，数控星环下降 2 米形成环抱造型，金紫色彩带礼花齐放完成压轴谢幕。', '总导演组/音乐总监', '定制主题曲伴奏带（含垫唱轨备份）、谢幕滚动字幕', '无线手持麦 20 支（提前编号贴标）、金色环保彩带机 8 台', '8 机位全开：航拍感摇臂高位大全景收尾+各艺人特写快切', 'stage-award'],
          ['媒体群访、获奖博主专访与红毯返场', '主会场灯光转为清场氛围模式，主持人播报外场粉丝见面会延长开放信息与明日分论坛日程；主舞台侧设媒体群访区供 Top 30 获奖博主接受群访。', '媒体中心/现场统筹', '直播结束包装板、群访背景板主 KV、媒体采访排期表', '媒体群访背景板 6m×3m、收音鹅颈麦 8 支、补光灯 4 组', '群访区 2 机位固定录制+媒体中心通稿配图实时分发', 'salon-meetup'],
          ['年度荣誉特别致敬：幕后内容守护者', '特别致敬平台审核员、剪辑师、摄像师与粉丝站管理员等幕后群体代表，大屏播放 60 秒幕后工作实录彩蛋，嘉宾与博主起立鼓掌致敬平凡中的专业。', '平台公共事务部/导演组', '幕后群像 60 秒混剪、致敬词字幕页', '致敬纪念徽章 30 枚、追光面灯', '群像照片缓慢横移叠化+台下观众鼓掌反应镜头', 'creator-experience'],
          ['品牌挚友共创秀：虚拟偶像与真人博主同台', '平台虚拟数字人 IP 与 2 位头部唱跳博主完成 AR 实时交互共舞，展现 AIGC 与虚拟制作前沿玩法；尾段植入首席赞助品牌定制彩蛋画面（提前审核）。', '虚拟技术组/导演组', 'AR 实时动捕渲染工程、虚拟人动作库（预录降级版双备份）', '红外动作捕捉点 12 个、AR 渲染服务器 2 台（主备）、绿幕/地屏追踪点', '虚拟摄像机追踪镜头直出 AR 合成流，确保电视观众视角完美叠加', 'stage-overview'],
          ['压轴彩蛋：年度百大创作人星光长廊点亮', '全场灯光暗下，舞台环形屏化作绵延光河，逐一亮起年度百大优质创作者头像与账号代号，全场博主打开手机手电筒组成线下星海，主持人宣布盛典圆满落幕并引导分区离场。', '总导演组/安保统筹', '百大创作者头像墙程序（支持手动跳帧）、安全离场语音提示音', '观众分区疏散导视牌、应急广播话筒、安保荧光指挥棒 120 根', '拉远至观众席最后排的史诗级全景收尾+字幕渐隐', 'kv-main']
        ],
        durations: [12, 8, 14, 12, 16, 12, 14, 14, 12, 14, 12, 10, 10, 8, 8, 4]
      },
      heat: {
        start: 17 * 60 + 30, end: 20 * 60 + 30,
        label: '热浪共创季（17:30–20:30 落日派对主盛典场）',
        segs: [
          ['落日音浪·电音狂欢节开场', 'DJ 开场秀搭配火柱安全特效（冷焰）与橙色气柱，全场灯光珊瑚橙渐变，500 名提前入场的粉丝手持荧光手环完成人浪互动。', '演艺统筹/灯控组', '电音混音 Set 音频（128–150 BPM）、频闪灯光 Cue 表', 'DJ 台、冷焰机 8 台（环保冷光配方）、气柱机 6 台', '高饱和色彩全景快切+观众人浪反打', 'stage-overview'],
          ['热浪主理人开场与热力值发布', '明星主持与 3 位生活/运动垂类博主以「城市运动场」情景剧方式开场，发布线上会场「热力值」挑战累计成绩单。', '导演组/内容运营', '情景剧背景视频、热力值冲刺进度条动效', '无线麦 4 支、情景道具滑板/篮球', '运动跟拍镜头+进度条角标', 'kv-main'],
          ['平台社区活力与青年趋势报告', '平台运营 VP 发布《2027 青年兴趣生活趋势报告》，解读城市运动、户外露营、国潮手作三大高增赛道并公布流量倾斜政策。', '平台运营部', '趋势报告宽屏 PPT、三大赛道代表性短视频混剪', '头戴麦 2 支、翻页器', '主讲人中景+趋势关键词字幕条', 'creator-experience'],
          ['街头到舞台：城市创作者巡游短片', '播放 5 分钟城市街头创作者纪实短片（滑板、街舞、Livehouse、独立设计），展示平台内容如何扎根真实城市街巷。', '内容制作组', '城市巡游纪录片 5 分钟版', '街头环境原声立体声扩声、追光灯', '大屏沉浸播放+现场街舞演员快闪衔接', 'stage-overview'],
          ['热浪第一批：年度活力运动与潮流先锋奖', '颁发 3 项潮流运动与生活方式奖项，获奖博主以创意走秀方式沿延伸台登场领奖，拒绝传统严肃排队。', '颁奖导演组', '动感鼓点颁奖音乐、时尚大字报风格包装模板', '橙色亚克力星芒奖杯 18 座、走秀定点灯位标', '斯坦尼康倒退跟拍走秀+定点pose抓拍', 'stage-award'],
          ['热力街舞 Battle 与齐舞大秀', '16 人街舞团进行 4 轮 Freestyle Battle 接 4 分钟原创齐舞，裁判由现场博主代表与观众声浪分贝仪共同担任。', '舞蹈编导/音响组', 'Battle 随机鼓点曲库（预清版权）、分贝仪实时上屏程序', '无线手持麦 4 支、地屏防滑保护板、街舞地胶垫', '低机位仰拍街舞动作+环绕轨道镜头', 'stage-award'],
          ['热浪第二批：年度鬼才创意与剧情反转奖', '颁发「年度脑洞大开创意奖」「年度剧情反转王」等 3 个幽默向奖项，由喜剧博主担任颁奖嘉宾现场即兴抛梗。', '内容导演/喜剧博主团队', '喜剧梗字幕卡（提词器双备）、爆笑名场面混剪 VCR', '奖杯 18 座、搞笑大金链子道具（调节气氛）', '反应镜头多切台下观众大笑表情', 'stage-award'],
          ['创作者吐槽大会：爆款的幕后糗事', '3 位头部剧情博主以 6 分钟吐槽脱口秀形式分享拍摄翻车经历与甲方沟通趣事（尺度预审），展现创作者真实可爱一面。', '脱口秀编剧组/内容组', '脱口秀提词器逐字稿、背景大字标语纯图形块', '复古立麦 3 支、高脚吧凳 3 把', '单人特写推近+观众席 reaction 快切', 'salon-meetup'],
          ['粉丝挑战赛：即兴 15 秒舞蹈接龙', '大屏随机播放 4 段平台热门舞蹈片段，台下 4 个粉丝方阵 PK 即兴接舞，镜头扫到哪排哪排起舞，实时投票选出「最强气氛方阵」。', '粉丝运营组/现场导演', '热门舞曲卡点剪辑 4 段、方阵投票计数器界面', '手持投票器/扫码投票通道、方阵手举牌 8 个', '观众席游机横扫+比分进度条画中画', 'fan-checkin'],
          ['热浪第三批：年度种草力与带货口碑大奖', '联合第三方数据机构发布年度高口碑商业内容榜单并颁奖，强调「真实体验、拒绝虚假种草」的内容价值观。', '商业化部/数据机构', '榜单方法论说明页、真实测评案例混剪', '金色麦穗星奖杯 12 座、数据发布手册', '颁奖标准三机位+获奖感言定帧', 'stage-award'],
          ['品牌热浪派对：客户内容共创签约', '邀请核心品牌代表上台参与「创意脑洞抽签箱」互动，现场抽取下一年度品牌×博主共创命题并签署年度框架合作备忘录。', '商业化部/活动策划', '命题抽签大屏动画、合作备忘录背景板', '巨型抽奖箱 1 个、定制卷轴 3 套、签字笔', '抽签惊喜反应特写+签约台标准合影', 'brand-booth'],
          ['落日音乐节压轴 Live Set', '3 组平台音乐人博主轮番上阵带来 20 分钟音乐节级 Live Set，最后一首全场大合唱，橙色纸飞机（可降解材质）漫天飞舞。', '音乐总监/演艺统筹', '乐队分轨播放系统（主备电脑）、全场灯光落日编程', '乐队全套乐器、手持纸飞机道具（环保可降解）', '音乐节级多机位快剪（摇滚/流行 MV 质感）', 'stage-overview'],
          ['热浪不打烊：After Party 外场接力', '主持人宣布主厅盛典告一段落，引导年轻观众移步外场「落日电台」露天 DJ 区继续社交，大屏切入外场 DJ 台实时画面与酒水补给站指引。', '现场统筹/外场导演', '外场实时信号窗口、安全分流路线图动画', '外场分流指示牌、手持荧光指挥棒', '内场摇臂拉远转场至外场航拍固定机位', 'market-overview'],
          ['年度公益微光特别荣誉', '致敬用内容助力乡村公益、无障碍科普与流浪动物救助的 5 位暖心创作者，播放公益机构感谢短片。', '企业社会责任部', '公益短片 60 秒、温暖橙光背景视觉', '公益纪念水晶牌 5 座、手持麦 2 支', '温情暖调中景、舒缓推拉镜头', 'collateral-kit'],
          ['跨屏联欢：百城线下观影团连线', '大屏分屏连线北京、上海、广州、成都、杭州等 10 个城市的粉丝线下观影团分会场，各分会场齐喊口号并展示地方特色应援横幅。', '粉丝运营部/转播技术组', '10 方多点视频会议矩阵系统（含备用线路）、分会场字幕条', '导播多画面分割器、音频延时器（防止回声）', '10 宫格分屏与单点切入交替', 'vip-lounge'],
          ['热浪终章：全场蹦迪派对与礼花收尾', '所有演职人员与博主上台自由跳舞谢幕，主持人致感谢词，漫天彩纸与金色亮片雨落下，大屏浮现明年盛夏再聚的主视觉邀约。', '总导演组', '蹦迪混音金曲串烧 6 分钟、明年邀约主 KV 动效', '金色亮片礼炮 12 台、手持发光气球道具（氦气安全替代灯球）', '高位大全景展现全场狂欢+人物群像特写混剪', 'kv-main']
        ],
        durations: [12, 8, 12, 10, 12, 12, 12, 12, 10, 12, 10, 20, 12, 8, 8, 0 + 0]
      }
    };
    // 修正第二方案末尾分钟，使合计严格 180 分钟（总时长按数组计算）
    officialSchemes.heat.durations[15] = 10;
    // 检查 heat 总和：12+8+12+10+12+12+12+12+10+12+10+20+12+8+8+10 = 180
    return assembleOfficialWithOptions(b, did, officialSchemes);
  }

  function assembleOfficialWithOptions(b, did, schemes) {
    const key = did.indexOf('heat') !== -1 || did.indexOf('热浪') !== -1 ? 'heat' : 'galaxy';
    const sc = schemes[key];
    const total = sc.durations.reduce(function (a, c) { return a + c; }, 0);
    const fixedEnd = sc.start + total;
    const labelDir = key === 'heat' ? 'heat-wave' : 'galaxy';
    const obj = assembleRundown(sc.start, fixedEnd, sc.segs, sc.durations, labelDir, sc.label);
    obj.endTime = minToTime(fixedEnd);
    obj.totalMinutes = total;
    return obj;
  }

  function assembleRundown(startMin, endMin, segs, durations, prefixId, label) {
    const items = [];
    let cursor = startMin;
    for (let i = 0; i < segs.length; i += 1) {
      const dur = durations[i];
      const s = cursor;
      const e = cursor + dur;
      items.push({
        id: prefixId + '-r' + pad2(i + 1),
        start: minToTime(s),
        end: minToTime(e),
        minutes: dur,
        segment: segs[i][0],
        content: segs[i][1],
        owner: segs[i][2],
        screenAv: segs[i][3],
        material: segs[i][4],
        broadcast: segs[i][5],
        visualRef: 'assets/visuals/' + segs[i][6] + '.png'
      });
      cursor = e;
    }
    return {
      startTime: minToTime(startMin),
      endTime: minToTime(endMin),
      totalMinutes: endMin - startMin,
      label: label,
      items: items
    };
  }

  // 预生成标准项以便汽车方案也能得到严格 16 个环节（补充 5 个汽车专属环节重新分配时间）
  const _origBuildRundown = buildRundown;
  buildRundown = function (brief, directionId) {
    const b = brief || {};
    const did = String(directionId || '');
    if (isAutoIndustry(b.industry, b.rawText, b.title)) {
      const r = _origBuildRundown(b, did);
      // 从 11 段基础扩充到严格 16 段，围绕汽车发布、试驾、车主社群、渠道激励补齐颗粒度
      const extraTemplates = [
        { after: 2, seg: '智驾安全白皮书与透明承诺发布', content: '品牌安全官登台发布《智能辅助驾驶安全白皮书》，公开 AEB 测试边界与驾驶员注意力监测机制，承诺所有传播素材明确标注「辅助驾驶非自动驾驶」，树立负责任科技企业形象。', owner: '安全质量部/法务合规组', av: '安全白皮书动画页、第三方测试报告封面图', mat: '演讲台、翻页器、白皮书实体纪念册（嘉宾席）', cast: '安全官特写+PPT 核心承诺条款定帧', img: 'creator-experience' },
        { after: 4, seg: '设计师手稿到实车：美学共创访谈', content: '外饰主设计师与内饰色彩材质专家（CMF）同台，展示从手绘草图到油泥模型再到量产实车的演化过程，现场邀请车主代表触摸对比不同内饰环保麂皮材质样板。', owner: '造型设计中心/公关部', av: '设计手稿推移动画、CMF 色板微距短片', mat: '内饰材质展示箱 4 套、访谈沙发 3 人位', cast: '材质触摸特写+设计手稿同屏对比', img: 'collateral-kit' },
        { after: 7, seg: '车主推荐官年度荣誉与车友会授旗', content: '颁发「年度最佳口碑推荐官」「年度最暖车友会会长」两项社群专属荣誉，老车主代表讲述热心帮助新车主的故事，品牌高管为全国 Top 10 车友会现场授旗。', owner: '用户运营部/社群中心', av: '车主推荐事迹 VCR、全国车友会分布地图', mat: '定制金属勋章 30 枚、车友会大旗 10 面', cast: '授旗仪式广角+车主感人讲述特写', img: 'stage-award' },
        { after: 10, seg: '经销商伙伴共创宣言与渠道战力誓师', content: '全国优秀经销商总经理代表与头部主播登台签署《透明服务与试驾体验承诺书》，公布「一小时响应、上门试驾、透明报价」三项渠道服务新标准，展示首批城市交付中心升级计划。', owner: '渠道销售部/经销商代表', av: '服务承诺大字动效、全国门店升级效果动画', mat: '签署台、承诺书卷轴 10 份、经销商旗帜', cast: '签署特写+全场经销商方阵起立鼓掌反打', img: 'vip-lounge' },
        { after: 13, seg: '直播云试驾连线与弹幕盲盒互动', content: '直播间观众通过弹幕投票决定外场试驾车接下来的测试科目（如 50km/h 麋鹿测试或自动泊车一把进），专业教练实时执行并连线讲解车身姿态传感器数据。', owner: '直播导播组/试驾教练组', av: '车载图传多画面（前向/侧向/车内 G 值表）', mat: '5G 车载图传背包 2 套、对讲机 6 台、计时器', cast: '车载鱼眼视角+G 值遥测表叠加画中画', img: 'brand-booth' }
      ];
      const base = r.items.slice();
      const segs = [];
      const durs = [];
      for (let i = 0; i < base.length; i += 1) {
        segs.push([base[i].segment, base[i].content, base[i].owner, base[i].screenAv, base[i].material, base[i].broadcast, base[i].visualRef.replace('assets/visuals/', '').replace('.png', '')]);
        durs.push(base[i].minutes);
      }
      extraTemplates.forEach(function (ex) {
        segs.splice(ex.after, 0, [ex.seg, ex.content, ex.owner, ex.av, ex.mat, ex.cast, ex.img]);
        durs.splice(ex.after, 0, 8);
      });
      // 将总时长压回标准 160/180 分钟（保持 16 段，每段 ≥5 分钟）
      const targetTotal = did.indexOf('city') !== -1 || did.indexOf('roam') !== -1 ? 160 : (did.indexOf('wild') !== -1 ? 180 : 160);
      const startMin = timeToMin(r.startTime);
      let scaled = durs.map(function (d) { return Math.max(5, Math.round((d * targetTotal) / durs.reduce(function (a, c) { return a + c; }, 0))); });
      let sum = scaled.reduce(function (a, c) { return a + c; }, 0);
      let guard = 0;
      while (sum !== targetTotal && guard < 1000) {
        const idx = guard % scaled.length;
        if (sum > targetTotal && scaled[idx] > 5) { scaled[idx] -= 1; sum -= 1; }
        else if (sum < targetTotal) { scaled[idx] += 1; sum += 1; }
        guard += 1;
      }
      return assembleRundown(startMin, startMin + targetTotal, segs, scaled, 'auto-' + did, r.label);
    }
    return _origBuildRundown(b, directionId);
  };

  // ── 3 套差异化创意方向 ────────────────────────────────────────────────────
  function generateDirections(brief) {
    const b = brief || {};
    if (isAutoIndustry(b.industry, b.rawText, b.title)) {
      return [
        {
          id: 'aurora-drive',
          name: '驭光而行·智启新程',
          slogan: '一束智电之光，照亮下一程出行想象',
          concept: '以「智能科技启蒙与新车首发高光」为精神内核，将纯电平台的光线折射、电流脉冲与智能驾驶激光雷达扫描线转化为空间主母题，打造一场充满未来秩序感与科技仪式感的新车上市发布盛典。让 800 位到场嘉宾在冷冽金属与温暖科技的对话中，直观感知新车「更聪明、更安全、更懂人」的产品灵魂。',
          story: '故事从一道划破城市夜幕的激光扫描线开始：光线穿过三维晶格化城市楼宇，汇聚成新能源电池包的蜂窝能量矩阵；随后光束延伸至主舞台巨大的电动星环装置，解锁新车前脸的日行灯语；最终光束化作 800 位车主与准车主手中的启程通行证，寓意每位参与者都是智能出行新时代的「首批驭光者」。',
          visualStyle: '未来极简科技主义融合包豪斯几何构成：大面积深空蓝金属拉丝质感与半透冰蓝色亚克力光导板碰撞，辅以激光雕刻感的精密参数化线条；图形语言取自激光雷达点云与电机磁力线，避免廉价霓虹堆砌，突出高级制造业精度。',
          palette: { primary: '#0E4FFF', secondary: '#06B6D4', accent: '#A5F3FC', bg: '#071229', text: '#0F172A' },
          spaceTone: '深空蓝打底、极光青流转、冰白高光提亮的沉浸式科技展厅；新车展示位采用博物馆级 Ra97 高显指面光确保车漆真实质感，氛围光全部退居轮廓线槽，绝不喧宾夺主。',
          materialKeywords: ['航空级阳极氧化铝', '冰蓝半透亚克力光导板', '激光雕刻导光亚克力', '超哑汽车金属漆贴膜', '无缝星空投影地毯', '可磁吸快换参数化展板'],
          commMainline: '「一束光的技术之旅」：预热期以激光雷达点云悬念海报引发猜想 → 爆发期聚焦新车激光首秀、工程师硬核拆解与百城同步试驾连线 → 长尾期沉淀为「驭光者说」真实车主用车科技科普专栏。',
          activityStructure: {
            id: 'st-launch-tech',
            name: '科技圣殿·硬核发布闭环',
            tagline: '先震撼亮相、再技术立信、后试驾锁单的三段式高能转化',
            scheduleShape: '14:00 外场智能科技外展 → 16:00 主剧场新车上市发布（90 分钟高密度硬核输出）→ 17:30 分组深度试驾与 VIP 品鉴 → 19:00 首批交付灯光秀',
            marketFocus: '外展聚焦「智能座舱实验室 + 三电技术透明工厂展」，用透明解剖车与 AR 透视装置把看不见的技术变成可感知体验',
            ceremonyFocus: '激光扫描揭幕 + 底盘透视数据发布 + 首批车主钥匙交付，强化新车的工程可信度与首发稀缺感',
            liveFocus: '8 机位 4K 科技转播（含车底机位、机械臂车拍与座舱第一视角），直播间专属 48 小时深度试驾预约通道',
            pros: [
              '上市信息密度高、技术传播抓手硬，极易获得汽车行业垂直媒体深度报道',
              '发布与试驾分时段分流（每场试驾严格限流），单日可承接 400+ 人次深度试驾并保障安全',
              '蓝青科技视觉与智能化卖点高度统一，利于后续城市巡展和商超快闪直接复用',
              '主舞台硬件投入聚焦核心揭幕一刻，传播爆点集中、制作预算转化效率高'
            ],
            cons: [
              '硬核参数输出较多，对普通女性用户与家庭客群的情感亲和力需要主持人话术中和',
              '外场科技装置互动门槛略高，需配置足量产品专家一对一讲解',
              '下午的上市发布时段线上自然流量峰值低于晚间黄金档，需加大付费投流预热预约'
            ],
            budgetFit: '高度适配 800 万元总盘：约 42% 投入舞美揭幕硬体与制播技术保障质感，26% 用于试驾车队与场地安全，18% 用于精准汽车垂媒与效果线索投放，14% 用于嘉宾接待与风险预备。'
          },
          score: 94
        },
        {
          id: 'wild-players',
          name: '旷野玩家·即刻出发',
          slogan: '别等风来，把生活开进旷野',
          concept: '围绕「逃离格子间、拥抱山海自由」的都市情绪价值，把新车塑造为连接城市与自然的「移动生活基地」。以旷野橙、岩石灰与森林绿构建温暖粗犷的户外美学，将 360 位车主代表的真实露营、亲子与自驾故事推到 C 位，让新车上市成为一场大型车友生活方式嘉年华。',
          story: '故事以一张「周末 48 小时逃离城市地图」展开：上午车主驾驶爱车穿越模拟砾石与溪流场景，午后在后备箱咖啡车与露营帐篷间交换城市故事，傍晚乐队在晚霞中开唱，夜幕降临时新车外放电点亮整片星空影院。每一位车主的尾箱都装着一种不被定义的生活方式。',
          visualStyle: '美式复古户外机能风 × 当代大地色艺术：粗粝岩石肌理背景板搭配温暖实木格栅，高饱和旷野橙作为帐篷、天幕与打卡旗帜的视觉锚点，森林绿帆布与金属铆钉点缀，营造松弛、真实、可触摸的高级露营质感。',
          palette: { primary: '#EA580C', secondary: '#44403C', accent: '#15803D', bg: '#FAF7F2', text: '#1C1917' },
          spaceTone: '明亮温暖的大地色系自然光影空间；大量采用真草坪（防火仿真草）、原木平台、帆布天幕与暖色串灯，弱化冰冷电子屏，强化人在自然中的呼吸感与社交松弛感。',
          materialKeywords: ['防水阻燃帆布天幕', '原木色防腐木地台', '做旧镀锌钢板展牌', '牛皮纸质感环保纸浆托', '户外编织绳网护栏', '实木浆压模具徽章'],
          commMainline: '「人生是旷野，不是轨道」：预热期发起 #我的后备箱能装下多少热爱# 全民挑战 → 爆发期主打车主露营生活节、外放电野炊实测与越野达人真实路况测评 → 长尾期沉淀全国 30 条官方认证「车主周末旷野路线」。',
          activityStructure: {
            id: 'st-camp-carnival',
            name: '旷野营地·日落生活节',
            tagline: '以车主生活方式为主角，让发布会在露营派对里自然发生',
            scheduleShape: '15:00 车主改装与后备箱市集开街 → 16:30 旷野落日上市发布（75 分钟松弛叙事）→ 18:00 星空露营晚宴与电音派对 → 全天循环预约制轻越野试驾',
            marketFocus: '全国 Top 50 车主改装车与创意后备箱摊位招募，叠加户外露营品牌跨界市集、宠物友好休息区与亲子自然手作工坊',
            ceremonyFocus: '岩石坡道实车驶出揭幕 + 百位车主星光授勋 + 外放电点亮全场露营灯串的创意启动仪式',
            liveFocus: '户外 GoPro 极限运动视角 + 无人机航拍露营全景 + 露营帐篷慢直播，强化「看了就想出发」的情绪种草',
            pros: [
              '车主参与感与归属感极强，UGC 真实口碑内容产出量是传统发布会的 3 倍以上',
              '旷野橙+露营场景极其出片，小红书与抖音自然流量池友好，传播破圈成本低',
              '巧妙将 800 万预算向体验型场景倾斜，弱化昂贵室内硬体舞美，性价比突出',
              '易与户外、露营、运动品牌开展跨界赞助联营，降低品牌方净投入'
            ],
            cons: [
              '户外场景受降雨、大风、高温等天气因素制约明显，必须同步配置 2000㎡ 室内备选篷房',
              '傍晚至夜间活动对周边居民噪音控制与散场交通疏导要求更高',
              '自由社交氛围下需投入更多人力维持试驾排队的纪律与核销秩序'
            ],
            budgetFit: '适配 800 万元预算并自带招商回血能力：场景搭建与市集装置占比可压至 22%，腾挪资金用于露营氛围体验与跨界赞助置换；适合联合 2–3 家户外生态伙伴共担外展搭建成本。'
          },
          score: 90
        },
        {
          id: 'city-roam',
          name: '智电星河·城市漫游',
          slogan: '与城市同频，让每次出发都有星光',
          concept: '立足都市年轻精英与女性家庭的审美偏好，以「城市夜游美学 + 智能移动第三空间」为主题。用电动蓝紫与液态银勾勒流光溢彩的都市天际线，把汽车定义为都市人独处、社交与灵感迸发的「第三生活空间」，通过夜间光影艺术与都市试驾地图传递精致科技感。',
          story: '灵感源自午夜城市里永不熄灭的橱窗灯光与车水马龙的光轨。新车如一艘银色太空舱穿梭在高楼光影之间：早高峰它是从容的通勤伴侣，午后它是移动咖啡馆，入夜后它的氛围灯与音响化身为私人 Livehouse。故事最终落在「人、车、城」温柔共生的画面里。',
          visualStyle: '赛博轻奢 × 都市流光艺术：液态金属银镜面材质反射城市霓虹，电光蓝紫渐变光带模拟长曝光车灯轨迹；整体采用高反射、高通透的玻璃与镜面结构，呈现极具杂志大片感的现代都会气质。',
          palette: { primary: '#5B4BFF', secondary: '#9333EA', accent: '#C0C7D6', bg: '#0D1026', text: '#111827' },
          spaceTone: '流光紫蓝氛围与香槟银金属细节交织的高定秀场风；主舞台采用无边界镜面延伸台倒映新车剪影，洽谈区以都市香槟吧和咖啡工坊替代传统商务桌椅。',
          materialKeywords: ['液态银镜面不锈钢', '幻彩镭射炫彩亚克力', '蓝紫渐变玻璃贴膜', '航空铝蜂窝高光板', '绒面吸音星空顶', '磁吸发光城市地图模块'],
          commMainline: '「城市夜行灵感企划」：预热期联合 10 位都市生活/摄影达人发起城市最美夜行路线征集 → 爆发期主打城市夜景无人机大秀、都市智能泊车极限挑战直播与车主夜间星光巡游 → 长尾期沉淀「智电星河城市夜游地图」年度城市生活方式 IP。',
          activityStructure: {
            id: 'st-city-night',
            name: '城市漫游·星夜发布剧场',
            tagline: '夜景光影艺术 × 都市街区巡游 × 商圈快闪试驾',
            scheduleShape: '17:00 城市生活美学外展与咖啡节 → 19:00 星夜发布剧场（100 分钟光影叙事）→ 20:40 城市巡游车队出发与夜间商圈试驾体验',
            marketFocus: '都市精品生活方式跨界（精品咖啡、独立香氛、城市文创）与车载好物市集结合，打造「后备厢城市灵感集市」',
            ceremonyFocus: '全息纱幕数字光车 + 实车破光登场 + 无人机夜空编队联动 + 百城交付中心同步点亮',
            liveFocus: '城市夜巡车载多机位直播（含夜视增强模式）+ 车内 K 歌/影院模式沉浸式第三视角体验',
            pros: [
              '蓝紫与液态银视觉调性极具高级感，容易打动年轻白领、女性购车决策者与设计圈层',
              '夜间灯光与无人机秀视觉冲击力强，极易产出微博热搜级城市地标传播素材',
              '将试驾场景嵌入真实城市商圈通勤与泊车路线，潜客代入感与下订转化路径短',
              '跨界咖啡、香氛、设计买手等多元品牌招商包容度高'
            ],
            cons: [
              '镜面与液态银材质对施工平整度和灯光反射控制要求苛刻，搭建监理成本高',
              '城市夜间巡游路线需提前与交警交通部门报备协调，跨区审批链条较长',
              '户外无人机秀存在空域审批与风雨停飞风险，需准备室内全息投影替代方案'
            ],
            budgetFit: '对 800 万元预算构成中等偏上的舞美挑战：需将无人机编队与全息投影控制在专项预算 95 万以内（对应「演艺与无人机灯光秀」分项），通过减少外展硬装面积、改用可租赁镜面桁架模块实现精准控本。'
          },
          score: 91
        }
      ];
    }

    return [
      {
        id: 'galaxy',
        name: '星河共鸣计划',
        slogan: '每一束微光，都值得被星河看见',
        concept: '以「宇宙星群共生」隐喻平台创作者生态：平台是深邃包容的夜空底座，每一位博主都是自带光谱的独特星辰，粉丝则是让星光得以共振的引力场。通过靛蓝、紫与电光青交织的星河视觉体系，将 2000 人的年度盛典升维为一场关于热爱、创作与彼此成就的沉浸式宇宙叙事，让头部博主有巅峰荣誉感、腰部成长型博主有被看见的希望、粉丝有与偶像灵魂共振的专属仪式。',
        story: '故事线分为「微光汇聚—星轨交汇—群星闪耀—星河永续」四幕：开场 2000 位观众手中的场控荧光棒随机闪烁，在智能中控驱动下逐渐汇聚成一条横跨全场的银河；年度数据发布时，各垂类创作者化作不同星座轨迹在环幕交织；颁奖时刻，每一座奖杯点亮都会在高空星幕留下一颗以创作者命名的恒星；尾声全场大合唱与星光长廊点亮，寓意个体的微光在平台生态里汇聚成永恒的星河 IP。',
        visualStyle: '深邃未来主义 × 新艺术流动曲线：以深空蓝（#0B1026）与高质感靛蓝（#4F46E5）为基底，紫罗兰（#7C3AED）作为情感与创造力过渡色，电光青（#06B6D4）作为数字生命力与高光点缀；主视觉图形采用参数化星轨螺旋与粒子星云渐变，材质上用拉丝黑钛金属、透光亚克力与激光雕刻导光板呈现宇宙深邃质感。',
        palette: { primary: '#4F46E5', secondary: '#7C3AED', accent: '#06B6D4', bg: '#0B1026', text: '#1E293B', surfaceBg: '#F7F8FC', gold: '#D4AF37' },
        spaceTone: '「外暖内深」双空间调性：外围市集采用浅雾白（#F7F8FC）空间底色搭配靛蓝与青色导光檐口，保证品牌商品高显色与明亮商业氛围；主盛典内场切换为深空黑蓝沉浸穹顶，让 LED 环幕、数控星环与激光秀释放最大视觉张力，PPT 正文采用浅色底深灰字保证阅读清晰。',
        materialKeywords: ['深空蓝拉丝阳极铝', '紫青渐变镭射亚克力', '星光透光软膜', '黑钛金属拉丝收边', 'LED 光纤星空顶', '参数化星环导光板', '低饱和雾面环保纸浆礼盒'],
        commMainline: '「寻找我的那一颗星」：预热期用「你的创作光谱测试」H5 和 100 位博主星空海报引发身份认同 → 爆发期围绕「2000 人共赴星海」直播事件、12 项年度奖项揭晓与百位创作者星光红毯制造全网声量峰值 → 长尾期将「星轨人物志」栏目化运营，把盛典沉淀为可每年复用的平台级荣誉 IP。',
        activityStructure: {
          id: 'st-galaxy-symphony',
          name: '星环交响·四幕史诗结构',
          tagline: '外围市集漫游 → 星环主剧场四幕荣誉交响 → 散场后粉丝星光夜市',
          scheduleShape: '13:00 外围市集与 8 大分区开放 → 18:15 星光红毯与内场暖场 → 19:00–22:00 四幕式主盛典（180 分钟）→ 20:00 起外场星光夜市延时开放至 22:30 承接散场分流',
          marketFocus: '市集按「内容品类星系」分区（生活星系、知识星系、潮流星系、次元星系），品牌展位作为「能量补给站」嵌入动线节点，兼顾出片与转化',
          ceremonyFocus: '严格围绕年度发布、12 项荣誉表彰、头部演讲、跨界舞台与粉丝心愿连麦展开，情绪曲线「震撼开场—温情共鸣—高潮迭起—群星归心」',
          liveFocus: '8 机位 4K 多平台直播 + 横屏盛典与竖屏「星光后台直击」双直播间并行，2 小时内产出首批 30 条高光切片',
          pros: [
            '叙事体系完整高级，与已生成的 10 张星河色板 AI 效果图天然契合，提案视觉说服力最强',
            '主盛典 19:00–22:00 完美卡位全网晚间流量黄金档，对站外破圈传播与媒体头条极为有利',
            '四幕结构将颁奖、演讲、表演与粉丝互动交错排布，有效规避长时段颁奖带来的审美疲劳',
            '「外暖内深」空间策略兼顾商业售卖转化率与舞台灯光效果，2000 万预算分配均衡稳健'
          ],
          cons: [
            '跨空间双调性（外围明亮/内场深邃）对导视连续性与转场灯光衔接设计要求较高',
            '夜间 22:00 散场正值城市交通晚高峰尾声，需配置充足的夜间加班地铁接驳引导与摆渡大巴',
            '定制数控星环与 3D 粒子内容制作周期较长，要求视觉分镜须在 T-60 天前定稿锁版'
          ],
          budgetFit: '最适配 2000 万元标准档预算：舞美硬体与环幕内容制作占比约 25%，灯光音响与 8 机位制播约 17%，达人嘉宾与演艺版权约 23%，市集搭建与传播投放约 22%，接待安保及应急预备金约 13%。'
        },
        score: 95
      },
      {
        id: 'heat-wave',
        name: '热浪共创季',
        slogan: '趁热上场，和热爱一起沸腾',
        concept: '抛弃严肃庄重的传统颁奖礼套路，以「城市青年文化音乐节 + 创作者运动会」为创意母题，用珊瑚橙的热情、落日金的温度与电光蓝的清爽，把博主与粉丝的关系从「台上仰望、台下鼓掌」重构为「同场竞技、一起上场」。核心主张是「内容来自街头与日常，荣誉也该有汗水和笑声」，让 2000 名参与者全程保持高能量多巴胺状态。',
        story: '整个场馆被设定为一个巨型「热浪能量站」：每位入场者领取一枚可 NFC 感应的「热力手环」，在市集挑战、游戏互动、弹幕应援中积攒个人热力值，并实时汇入全场的「热力瀑布大屏」。当热力值冲破三个里程碑关卡，舞台解锁不同的惊喜嘉宾返场与福利红包雨，让每位粉丝真正决定盛典的走向与彩蛋。',
        visualStyle: '孟菲斯波普几何 × 落日冲浪美学：大胆使用珊瑚橙（#FF6B4A）、落日金（#FFB800）与电光蓝（#2563EB）高对比撞色，配合圆润胶囊图形、波浪曲线、棋盘格和喷漆涂鸦肌理；字体气质张扬现代，物料大量采用复古运动号码布、腕带与徽章勋章语言。',
        palette: { primary: '#FF6B4A', secondary: '#FFB800', accent: '#2563EB', bg: '#FFF8F2', text: '#1F2937' },
        spaceTone: '全空间高明亮快基调：采用白色桁架喷塑 + 高饱橙色遮阳帆 + 蓝色运动地胶跑道线条，宛如一座大型城市青年运动公园；主舞台设计为弧形「滑板碗池」延伸造型，拉近表演者与台下年轻人的距离。',
        materialKeywords: ['高饱和橙色喷塑桁架', '透气防晒遮阳帆', '运动跑道 PVC 拼接地胶', '刺绣魔术贴徽章', '复古搪瓷纪念杯', '杜邦纸 Tyvek 手腕带', '环保瓦楞纸创意展架'],
        commMainline: '「趁热上场，别做围观群众」：预热期发起 #15 秒上场挑战# 全民任务赛，博主带队 PK 引发跟拍热潮 → 爆发期主打「粉丝方阵 Battle」「创作者吐槽大会」等强互动热搜话题与多巴胺色彩视觉刷屏 → 长尾期沉淀「热浪城市巡回赛」季度性线下社群活动子 IP。',
        activityStructure: {
          id: 'st-heat-carnival',
          name: '落日派对·音乐季狂欢结构',
          tagline: '17:30 落日开场 → 音乐/游戏/荣誉高密度混搭 → 20:30 外场 After Party',
          scheduleShape: '14:00 热浪运动市集与方阵签到 → 16:30 粉丝挑战赛晋级赛 → 17:30–20:30 落日音乐节式主盛典（180 分钟）→ 20:30 外场落日电台 After Party 至 22:00',
          marketFocus: '市集变身「青年灵感运动场」：设置滑板体验道、街头篮球投篮机、手作快闪摊位与品牌能量补给水站，强参与、强消耗、强停留',
          ceremonyFocus: '将奖项拆解为 4 轮短平快「热浪时刻」，穿插街舞 Battle、吐槽脱口秀与粉丝方阵 PK，强调娱乐性与反转笑点',
          liveFocus: '综艺感多机位真人秀导播风格（强调弹幕玩梗字幕花字包装与 reaction 镜头），主打抖音/快手/B站短视频名场面自然裂变',
          pros: [
            '情绪价值拉满、名场面密集，极容易产出适合短视频二次传播的爆笑与高燃切片',
            '年轻人的平等共创感最强，粉丝不再是旁观者而是决定热力值走向的主角',
            '珊瑚橙+落日金在户外白天及落日时段极其醒目出片，外场市集与打卡区传播效率极高',
            '轻综艺化环节对巨额舞美硬体依赖较低，可以把预算更多投向宣发投流与粉丝福利'
          ],
          cons: [
            '综艺化与吐槽环节尺度把控难度较大，需配备严格内容审稿与舆情风控团队，防止玩笑过度引发粉丝互撕',
            '高饱和大红大橙配色如果执行不到位容易显得廉价嘈杂，对材质工艺与留白比例要求高',
            '17:30 傍晚开场对部分工作日跨城赶来的媒体与品牌客户交通准点率构成挑战'
          ],
          budgetFit: '适配 2000 万预算中的「传播导向型」结构：舞美重硬体投入可下调至 12% 左右，将释放出的 5–8 个百分点转投线上话题投流、粉丝互动福利与街舞/音乐阵容内容制作。'
        },
        score: 89
      },
      {
        id: 'dimension-league',
        name: '次元破壁者联盟',
        slogan: '打破第四面墙，让热爱跨越次元',
        concept: '面向 Z 世代、二次元、虚拟偶像与 AIGC 前沿内容浪潮，构建一座现实与虚拟交叠的「赛博平行宇宙枢纽」。以赛博青、玫红紫与深空黑打造高辨识度未来街头视觉，核心概念是「破壁」——打破线上屏幕与线下现场的墙、打破虚拟偶像与真人博主的墙、打破粉丝与创作者身份的墙，打造一场极具科技感与圈层归属感的先锋内容嘉年华。',
        story: '故事背景设定为「现实世界服务器出现了一次美丽的乱码」：一股来自内容宇宙的赛博脉冲击穿次元壁，在主舞台打开一道巨型「虫洞光门」。3 个小时里，虚拟偶像从屏幕中走出与真人舞者同台竞技，观众通过实时投票决定数字分身的外貌进化，粉丝在「跨次元指令台」发布任务召唤博主完成现实挑战，最终所有碎片重组为完整的未来内容宇宙徽章。',
        visualStyle: '赛博朋克 2.0（Clean Cyber）× 故障艺术（Glitch Art）× 像素矩阵：深空黑（#090D1A）主背景上，赛博青（#00F0FF）与玫红紫（#FF2E93）形成标志性的霓虹对比，点缀全息镭射彩虹光；图形元素使用扫描线、像素点阵、HUD 界面框与条码感装饰线（不包含有含义文字）。',
        palette: { primary: '#0891B2', secondary: '#D946EF', accent: '#00F0FF', bg: '#090D1A', text: '#E2E8F0' },
        spaceTone: '全黑空间包裹的高沉浸赛博空间：地面采用镜面黑地毯与发光地埋线，展位采用黑色工业脚手架结构 + 彩色亚克力霓虹灯管字（图形符号）+ 全息风扇阵列，宛如一座地下未来电子艺术展。',
        materialKeywords: ['黑色工业脚手架', '全息镭射幻彩膜', 'CNC 切割霓虹亚克力管', '镜面黑不锈钢地台', 'LED 全息风扇屏', '像素风软胶滴塑挂件', '温感变色油墨纪念票根'],
        commMainline: '「破壁信号已接收」：预热期用神秘赛博摩斯电码海报与虚拟人直播预告引发解谜讨论 → 爆发期主打「虚拟×真人跨次元同台」「AIGC 现场作画挑战」与赛博空间云逛展，攻占二次元与科技媒体头条 → 长尾期将平台虚拟数字人 IP「星核少女/创界使者」打造为常态化虚拟主播资产，持续承接日常直播与品牌联名。',
        activityStructure: {
          id: 'st-dimension-gate',
          name: '虫洞跃迁·跨次元双线结构',
          tagline: '线下赛博枢纽 × 线上元宇宙平行会场同步破壁',
          scheduleShape: '12:00 赛博市集与全息装置开放 → 17:30 虚拟红毯与数字分身采集 → 18:30–21:30 主盛典（180 分钟跨次元剧场）→ 全时段元宇宙线上平行会场同步互动',
          marketFocus: '市集按「赛博街区+谷圈（周边谷子）集市+VR 沉浸舱」布局，设置官方正版周边交换集市与 AIGC 即时生成专属星卡体验站',
          ceremonyFocus: '全息纱幕与 AR 追踪大舞台为核心，奖项穿插虚拟偶像颁奖嘉宾、实时动捕数字分身感言与弹幕投票决定「次元人气王」',
          liveFocus: 'XR 扩展现实直播间 + 线上 3D 虚拟会场（数字分身社交）+ 主直播三路分发，科技感拉满但重度依赖渲染与网络冗余',
          pros: [
            '视觉风格极具圈层穿透力，精准抓住年轻二次元、游戏与科技数码人群，品牌年轻感标签极强',
            'XR/AR/虚拟人等前沿技术噱头足，天然适合数码 3C、游戏、潮玩类品牌赞助买单',
            '「元宇宙平行会场」突破场馆 2000 人物理容量天花板，线上用户拥有专属参与仪式',
            'VR 体验、全息谷圈等互动业态客单价高，为市集现场售卖开辟高毛利新品类'
          ],
          cons: [
            'XR 追踪与实时渲染技术链路复杂，现场执行翻车风险高于传统 LED 舞台，必须配备双倍技术备份',
            '偏二次元与赛博审美对生活方式、母婴、传统快消类受众的审美包容性相对较弱',
            '线上虚拟会场若底层服务器承载不足易出现卡顿排队，影响用户口碑与舆情'
          ],
          budgetFit: '适配 2000 万预算中的「技术先锋型」高配置：需要倾斜多媒体内容制作与 AR/XR 技术预算（合计需超 18%），相应压缩实体搭建与明星传统艺人演出成本，整体风险偏激进但传播差异化最强。'
        },
        score: 88
      }
    ];
  }

  // ── 数据勾稽与一致性检查 ──────────────────────────────────────────────────
  function validateConsistency(proposalLike) {
    const p = proposalLike && typeof proposalLike === 'object' ? proposalLike : {};
    const b = p.brief || p;
    const checks = [];
    const add = function (id, label, pass, detail) {
      checks.push({ id: id, label: label, pass: !!pass, detail: String(detail) });
    };

    // 1. audience_sum
    const groups = Array.isArray(b.audienceGroups) ? b.audienceGroups : [];
    const gSum = groups.reduce(function (s, g) { return s + toNum(g && g.count, 0); }, 0);
    const pTotal = toNum(b.peopleTotal, 0);
    add('audience_sum', '四类人群合计等于现场总人数', groups.length === 4 && gSum === pTotal && pTotal > 0,
      '当前 ' + groups.length + ' 组人群合计 ' + gSum + ' 人，Brief 目标总人数 ' + pTotal + ' 人' + (gSum === pTotal ? '，口径一致' : '，差额 ' + (pTotal - gSum) + ' 人'));

    // 2. budget_sum & 3. budget_pct
    const budgetObj = p.budget && Array.isArray(p.budget.items) ? p.budget : (Array.isArray(p.budgetItems) ? { items: p.budgetItems, totalWan: b.budgetTotalWan } : null);
    const bItems = budgetObj ? budgetObj.items : [];
    const targetWan = budgetObj && budgetObj.totalWan !== undefined ? toNum(budgetObj.totalWan, toNum(b.budgetTotalWan, 0)) : toNum(b.budgetTotalWan, 0);
    if (bItems.length > 0) {
      const vb = validateBudget(bItems, targetWan);
      const sumTicks = bItems.reduce(function (s, it) { return s + Math.round(toNum(it.amountWan, 0) * 10); }, 0);
      const sumWan = sumTicks / 10;
      const pctSum = Math.round(bItems.reduce(function (s, it) { return s + Math.round(toNum(it.pct, 0) * 10); }, 0)) / 10;
      add('budget_sum', '预算分项金额之和等于总预算', sumTicks === Math.round(targetWan * 10) && bItems.every(function (it) { return toNum(it.amountWan, -1) >= 0; }),
        '预算分项 ' + bItems.length + ' 项合计 ' + sumWan + ' 万元，目标总预算 ' + targetWan + ' 万元');
      add('budget_pct', '预算占比之和等于 100.0%', Math.abs(pctSum - 100) < 1e-6, '当前占比合计 ' + pctSum.toFixed(1) + '%（要求 100.0%）');
    } else {
      add('budget_sum', '预算分项金额之和等于总预算', false, '未找到预算分项 items 数据');
      add('budget_pct', '预算占比之和等于 100.0%', false, '未找到预算分项占比数据');
    }

    // 4. rundown_continuous & 5. rundown_duration
    const rd = p.rundown || (p.rundownItems ? { items: p.rundownItems, totalMinutes: p.rundownTotalMinutes } : null);
    if (rd && Array.isArray(rd.items) && rd.items.length) {
      let contOk = true;
      let sumM = 0;
      let prevE = null;
      for (let i = 0; i < rd.items.length; i += 1) {
        const it = rd.items[i];
        const s = timeToMin(it.start);
        const e = timeToMin(it.end);
        if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s || it.minutes !== e - s) contOk = false;
        if (prevE !== null && s !== prevE) contOk = false;
        prevE = e;
        sumM += Number.isFinite(e - s) ? e - s : 0;
      }
      add('rundown_continuous', 'Rundown 相邻首尾相接无重叠', contOk, '共 ' + rd.items.length + ' 个环节，首末时间 ' + rd.items[0].start + '–' + rd.items[rd.items.length - 1].end + (contOk ? '，时间轴严丝合缝' : '，存在时间断档/重叠或格式错误'));
      const declaredM = toNum(rd.totalMinutes, NaN);
      add('rundown_duration', 'Rundown 时长之和等于总时长', sumM === declaredM && sumM > 0, '环节分钟相加为 ' + sumM + ' 分钟，声明 totalMinutes=' + declaredM + ' 分钟');
    } else {
      add('rundown_continuous', 'Rundown 相邻首尾相接无重叠', false, '缺少 Rundown 环节数据');
      add('rundown_duration', 'Rundown 时长之和等于总时长', false, '缺少 Rundown 时长数据');
    }

    // 6. zones_7_elements
    const zones = Array.isArray(p.zones) ? p.zones : [];
    const zFields = ['goal', 'participation', 'queue', 'staffing', 'equipment', 'mediaOutput', 'brandIntegration'];
    let zOk = zones.length === 8;
    let badZone = '';
    zones.forEach(function (z) {
      zFields.forEach(function (f) {
        const v = z && z[f] !== undefined ? String(z[f]).trim() : '';
        if (v.length < 8) { zOk = false; badZone = (z && z.name) || '未命名分区'; }
      });
    });
    add('zones_7_elements', '8 大互动分区 7 要素齐全', zOk, '共 ' + zones.length + ' 个分区，每区核验 7 要素非空（≥8 字）' + (badZone ? '；异常分区：' + badZone : ''));

    // 7. modules_coverage
    const mods = Array.isArray(p.modules) ? p.modules : [];
    const modIds = mods.map(function (m) { return m && m.id; });
    const mIdsOk = [1, 2, 3, 4, 5, 6, 7, 8, 9].every(function (n) { return modIds.indexOf('m' + n) !== -1; });
    add('modules_coverage', '9 大核心模块齐全', mods.length === 9 && mIdsOk, '当前模块数 ' + mods.length + '（要求 m1–m9 共 9 项）');

    // 8. guest_compliance
    const disc = p.guests && p.guests.disclaimer ? String(p.guests.disclaimer) : '';
    const gCats = p.guests && Array.isArray(p.guests.categories) ? p.guests.categories.length : 0;
    const gOk = disc.indexOf('拟邀') !== -1 && disc.indexOf('非已确认') !== -1 && gCats >= 5;
    add('guest_compliance', '嘉宾含拟邀非确认合规声明', gOk, '嘉宾免责声明：「' + (disc || '缺失') + '」，嘉宾分类 ' + gCats + ' 类（要求 ≥5 类）');

    // 9. risk_count
    const risks = Array.isArray(p.risks) ? p.risks : [];
    const rOk = risks.length >= 10 && risks.every(function (r) { return r && r.trigger && r.prevention && r.emergency && r.owner; });
    add('risk_count', '风险清单数量充足且要素完整', rOk, '当前风险 ' + risks.length + ' 项（要求 ≥10 项且含触发条件/预防/应急/责任人）');

    // 10. sponsor_logic
    const tiers = p.sponsorship && Array.isArray(p.sponsorship.tiers) ? p.sponsorship.tiers : [];
    let spOk = tiers.length >= 4;
    for (let i = 1; i < tiers.length; i += 1) {
      if (!(toNum(tiers[i - 1].priceWan, 0) > toNum(tiers[i].priceWan, 0))) spOk = false;
    }
    tiers.forEach(function (t) {
      if (!t || !Array.isArray(t.rights) || t.rights.length < 4) spOk = false;
    });
    add('sponsor_logic', '赞助档位价格有序权益递进', spOk, '共 ' + tiers.length + ' 档赞助：' + tiers.map(function (t) { return t.level + ' ' + t.priceWan + ' 万'; }).join(' > '));

    const failed = checks.filter(function (c) { return !c.pass; });
    const warnings = [];
    if (Array.isArray(p.awards) && p.awards.length < 12) warnings.push('当前奖项为 ' + p.awards.length + ' 项，建议保持 12 项体系完整度');
    if (rd && rd.items && rd.items.length !== 16) warnings.push('当前 Rundown 为 ' + rd.items.length + ' 个环节（本引擎标准配置为 16 个环节）');
    return {
      ok: failed.length === 0,
      errors: failed.map(function (c) { return '[' + c.id + '] ' + c.detail; }),
      warnings: warnings,
      checks: checks
    };
  }

  return {
    VERSION: VERSION,
    BUDGET_TIERS: BUDGET_TIERS,
    BUDGET_TIER_LABELS: BUDGET_TIER_LABELS,
    REQUIRED_MODULES: REQUIRED_MODULES,
    parseBrief: parseBrief,
    extractDocxText: extractDocxText,
    buildBudget: buildBudget,
    rebalanceBudget: rebalanceBudget,
    validateBudget: validateBudget,
    timeToMin: timeToMin,
    minToTime: minToTime,
    validateRundown: validateRundown,
    buildRundown: buildRundown,
    generateDirections: generateDirections,
    validateConsistency: validateConsistency
  };
});
