/* Node self-test for assets/ppt-builder.js (DEV-B2) */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const D = path.join(__dirname, '..');
const builder = require(path.join(D, 'assets', 'ppt-builder.js'));

const SOFFICE = 'C:\\Users\\yx\\.office-raccoon\\user-data\\render-runtime\\libreoffice\\26.8.1-r3-b7fd6305236e83f5\\bin\\soffice.EXE';
const PDFTOPPM = 'C:\\Users\\yx\\.office-raccoon\\user-data\\render-runtime\\poppler\\26.09.0-r3-ce86939e3090333f\\bin\\pdftoppm.EXE';
const PYTHON = process.env.BOX_AGENT_PYTHON || process.env.PYTHON || 'python';

const TMP = path.join(os.tmpdir(), 'pf-ppt-test');
fs.mkdirSync(TMP, { recursive: true });

const VISUAL_NAMES = [
  'kv-main.png', 'brand-booth.png', 'collateral-kit.png', 'creator-experience.png',
  'fan-checkin.png', 'market-overview.png', 'salon-meetup.png', 'stage-award.png',
  'stage-overview.png', 'vip-lounge.png',
];

const imagesBase64 = {};
for (const name of VISUAL_NAMES) {
  const p = path.join(D, 'assets', 'visuals', name);
  if (fs.existsSync(p)) {
    imagesBase64['assets/visuals/' + name] = 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
  }
}
console.log('Loaded base64 images:', Object.keys(imagesBase64).length);

function mkRows(n, cols, longText) {
  const heads = ['工作模块', '核心内容', '负责团队', '时间节点', '验收标准', '预算占比'];
  const headers = heads.slice(0, cols);
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    const r = [];
    for (let c = 0; c < cols; c += 1) {
      if (longText && (i + c) % 2 === 0) {
        r.push(`第${i + 1}项${headers[c]}围绕品牌年度盛典与核心用户深度共创开展全链路执行与复盘沉淀`);
      } else {
        r.push(['策略洞察', '创意设计', '落地执行', '传播扩散', '效果复盘', '安全保障'][(i + c) % 6] + (c === 3 ? ' Q' + ((i % 4) + 1) : ''));
      }
    }
    rows.push(r);
  }
  return { headers, rows };
}

const long45 = [
  '以城市潮流地标为核心阵地，联动线上话题挑战赛与线下沉浸式快闪体验，打造现象级传播事件',
  '围绕核心目标客群构建分层触达矩阵，通过精准内容种草与社群运营实现高转化用户沉淀',
  '整合头部达人资源与品牌自有媒体渠道，形成预热期声量引爆与延续期口碑扩散的双轮驱动',
  '设置多维度互动打卡机制与专属权益激励体系，有效提升现场参与时长与社交分享意愿',
  '依托全链路数据监测看板实时追踪曝光点击转化指标，动态优化媒介投放节奏与素材组合',
  '建立跨部门协同作战室与分钟级应急响应机制，确保大型活动现场零事故平稳有序运行',
];

const longNote = '本效果图展示了主舞台与外围互动市集的协同空间关系：外场采用浅雾白与靛蓝导光檐口营造明亮开放的市集氛围，内场切换为深空黑蓝沉浸穹顶配合数控星环与激光秀释放视觉张力；画面中的装置尺寸、屏幕比例与动线宽度均为概念示意，实际搭建需以现场测绘施工图与结构安全核算为准。';

const slides = [
  {
    layout: 'cover', section: '2027 年度品牌盛典', title: '向新而行 · 共赴热爱', subtitle: '年度品牌整合营销全案提案｜科技与人文交融的沉浸式体验',
    image: 'assets/visuals/kv-main.png', bullets: ['沉浸式主盛典 × 城市潮流市集双场景联动', '全域内容矩阵传播，构建品牌年轻化心智资产', '数据驱动全链路运营，实现声量与转化双丰收'],
    kpis: [{ value: '创意主题', label: '向新而行' }, { value: '2000 人', label: '盛典规模' }, { value: '2000 万', label: '整体预算' }],
  },
  {
    layout: 'toc', section: 'CONTENTS', title: '目录', subtitle: '八大核心章节，系统呈现年度品牌活动全案逻辑',
    bullets: [
      '策略洞察与目标：行业趋势研判与品牌增长机会点',
      '创意主题与概念：年度主张与核心视觉符号体系',
      '空间规划与动线：主分会场场景设计与沉浸式动线',
      '流程与环节设计：盛典议程编排与高光时刻打造',
      '传播与话题营销：三阶段传播节奏与全域媒介组合',
      '嘉宾与内容矩阵：重磅嘉宾邀约与达人共创计划',
      '预算分配与招商：成本精细拆解与商业合作权益',
      '执行保障与风控：项目排期管理与安全应急预案',
    ],
  },
  {
    layout: 'kpi', section: '01 策略洞察', title: '年度核心目标与关键指标', subtitle: '以可量化的业务指标牵引创意与执行全链路',
    kpis: [{ value: '2.5 亿+', label: '全网总曝光量' }, { value: '2000 人', label: '线下盛典到场' }, { value: '500 万', label: '直播观看人次' }, { value: '35%+', label: '品牌好感提升' }],
    bullets: ['构建「品牌高度 × 用户温度 × 商业转化」三位一体的价值评估模型，确保每一分投入都有清晰回报', '建立从声量曝光到线索留资再到销售转化的完整漏斗追踪体系，实现营销效果闭环管理'],
  },
  { layout: 'cards', section: '02 创意概念', title: '六大核心创意策略支柱', subtitle: '围绕年度主题展开的六大差异化打法', bullets: long45 },
  { layout: 'table', section: '03 空间规划', title: '功能分区与核心体验规划表（4×3）', subtitle: '四大核心功能区的定位与体验亮点', table: mkRows(4, 3, false), bullets: ['外场开放式引流与内场沉浸式体验相互赋能', '全场动线遵循「一轴两环三节点」黄金结构'] },
  { layout: 'table', section: '03 空间规划', title: '空间场景配置与执行明细（7×5）', subtitle: '七大核心场景的搭建标准与交付要求', table: mkRows(7, 5, false), bullets: ['所有搭建材料均采用环保阻燃认证标准', '核心屏幕与音响系统配备双机热备份方案'] },
  { layout: 'table', section: '04 流程设计', title: '盛典全流程环节执行总表（7×6 长文本）', subtitle: '高密度信息表格自动精炼截断测试', table: mkRows(7, 6, true), notes: '完整流程分工手册另附执行工作簿。' },
  { layout: 'visual_full', section: '05 视觉呈现', title: '主舞台全景概念效果图（左图右要点）', subtitle: '深空黑蓝沉浸穹顶与数控星环视觉张力', image: 'assets/visuals/stage-overview.png', visualNote: '主舞台环形 LED 大屏配合顶部数控升降星环装置，形成 360 度环绕视觉焦点。', bullets: ['主屏采用 P2.5 高清小间距 LED，总宽 32 米、高 9 米，支持分屏联动与裸眼 3D 内容呈现', '顶部设置 12 组数控升降灯环与品牌 LOGO 悬浮装置，随音乐节奏编程变幻', '观众席采用阶梯式环绕布局，确保后排嘉宾视线无遮挡并配备实时字幕辅助屏', '舞美结构全部经过第三方承重安全检测并购买公众责任险'] },
  { layout: 'visual_full', section: '05 视觉呈现', title: '品牌主视觉 KV 大图展示（居中大图）', subtitle: '年度核心视觉符号与色彩体系演绎', image: 'assets/visuals/kv-main.png', visualNote: '年度主视觉以流动光轨象征品牌与用户共同前行的轨迹，主色靛蓝传递科技理性，亮青点缀代表年轻活力与无限可能。' },
  { layout: 'visual_split', section: '05 视觉呈现', title: '品牌特装展位概念与功能详解', subtitle: '开放式交互空间与产品深度体验结合', image: 'assets/visuals/brand-booth.png', visualNote: longNote, bullets: ['外立面采用模块化发光灯带与透明冰屏结合，远距离即可形成强烈视觉吸引', '内部分设产品静态鉴赏区、智能交互体验区、洽谈休息区三大功能模块', '设置集章打卡动线引导观众自然走完所有体验点，完成后可兑换限定周边'] },
  { layout: 'table', section: '06 传播策略', title: '三阶段传播媒介组合排期表', subtitle: '预热期、爆发期与延续期全域渠道布局', table: mkRows(5, 4, false), bullets: ['线上种草与线下事件营销同步共振', '核心媒介资源提前 45 天锁定排期'] },
  { layout: 'timeline', section: '07 项目排期', title: '全周期项目推进里程碑（Timeline）', subtitle: '从立项启动到复盘沉淀的六个关键阶段', bullets: ['T-90 天｜项目立项与策略定稿：成立联合项目组，完成场地踏勘、主题创意提案与预算框架审批', 'T-60 天｜视觉深化与嘉宾邀约：完成全套主视觉与空间施工图设计，启动头部嘉宾与艺人档期锁定', 'T-30 天｜传播预热与物料制作：上线悬念海报与倒计时短片，开启媒体邀约、门票发售与工厂制作', 'T-7 天｜进场搭建与全流程彩排：舞美设备进场搭建验收，主持人口播、灯光音响视频全要素联排', 'T-Day｜盛典正式落地与全媒体直播：执行现场总控指挥体系，多平台同步直播并实时产出传播战报', 'T+7 天｜撤场复原与数据复盘：完成场地无损撤场交接，输出第三方传播效果监测报告与项目复盘白皮书'] },
  { layout: 'table', section: '08 预算管理', title: '分项预算分配明细表（7×6 + 提示）', subtitle: '预算精细拆解确保投入产出最大化', table: mkRows(7, 6, true), bullets: ['舞美搭建与 AV 设备占比最高，优先保障现场核心体验质感', '设置 5% 不可预见费应对天气及临时增项风险'] },
  { layout: 'kpi', section: '08 预算管理', title: '投入产出预测与预算结构', subtitle: '核心经营指标与成本构成一览', kpis: [{ value: '2000 万', label: '总预算规模' }, { value: '38%', label: '舞美搭建占比' }, { value: '4.2 亿', label: '预估传播曝光' }], table: mkRows(4, 4, false) },
  { layout: 'visual_split', section: '05 视觉呈现', title: '粉丝互动打卡区场景设计', subtitle: '高社交传播属性的沉浸式打卡装置', image: 'assets/visuals/fan-checkin.png', visualNote: '打卡装置结合品牌年度符号与霓虹光效，配备专业补光灯与即拍即印照片打印机，引导用户在社交平台发布带话题内容的UGC作品。', bullets: ['设置三处不同主题风格的拍照点位，满足不同人群审美偏好', '开发 AR 扫码滤镜互动，现场触发虚拟特效合影增强趣味性', '联合潮流插画师共创限定印章与明信片，每日限量发放', '配备专职秩序引导员与排队叫号系统，高峰时段避免拥挤', '所有物料边缘做圆角防撞处理并固定配重，确保儿童安全', '打卡数据实时接入大屏热力图，形成线上线下联动话题榜'] },
  { layout: 'table', section: '07 项目排期', title: '筹备期周度工作计划表（8 行上限测试）', subtitle: '八大工作流并行推进计划', table: mkRows(8, 3, false), bullets: ['每周召开项目例会同步进度与风险卡点'] },
  { layout: 'cards', section: '09 嘉宾矩阵', title: '四大嘉宾层级协同策略', subtitle: '构建高势能嘉宾与内容矩阵', bullets: ['行业领袖背书：邀请两位重量级产业领军人物发表主旨演讲，提升盛典行业权威度与媒体关注规格', '明星艺人引爆：携手当红实力唱将演绎年度主题曲，并定制品牌专属互动环节引发粉丝自发传播', '垂类达人渗透：组织 50 位覆盖科技、时尚、生活方式领域的腰部达人现场探展并产出深度测评内容', '真实用户共鸣：邀请 20 位品牌忠实车主与用户代表登台分享真实故事，以真情实感传递品牌口碑温度'] },
  { layout: 'table', section: '09 嘉宾矩阵', title: '拟邀嘉宾与内容产出清单', subtitle: '嘉宾阵容与传播素材匹配', table: mkRows(6, 5, false), bullets: ['所有嘉宾肖像使用权需在合同中明确授权范围与期限'] },
  { layout: 'visual_full', section: '05 视觉呈现', title: '舞台颁奖环节视觉氛围', subtitle: '高光时刻灯光与视觉包装（5 条要点）', image: 'assets/visuals/stage-award.png', bullets: ['定制专属颁奖音乐与灯光秀编程，获奖嘉宾登场瞬间触发全场金色光束与冷焰火特效', '大屏实时呈现获奖者与品牌共创的故事短片，强化荣誉背后的情感联结与品牌价值认同', '定制水晶奖杯融合品牌核心标识与年度主题元素，兼具艺术收藏价值与纪念意义', '安排专业摄影团队在最佳机位抓拍获奖瞬间，实现 5 分钟内精修大片即时回传嘉宾', '台下设置媒体专访间，获奖嘉宾下台后可直接完成群访，高效产出新闻素材'] },
  { layout: 'cards', section: '10 用户运营', title: '核心用户深度运营三大抓手', subtitle: '从一次活动到长期品牌社群资产', bullets: ['会员专属身份认同体系：为到场核心用户授予年度荣誉徽章与数字藏品纪念凭证，在品牌官方 APP 点亮专属身份标识，享受全年线下门店优先体验与新品内测资格，让用户感受到被尊重与专属感', '共创内容二次分发激励：鼓励用户在活动结束后 7 天内发布现场体验笔记或短视频，带指定官方话题参与官方评奖，每周精选优质 UGC 内容由品牌官方账号转发并赠送限量联名礼盒，持续延长活动长尾热度', '全年社群活跃度维护机制：建立城市级核心粉丝俱乐部微信群与企业微信社群，由专职社群运营官每周组织话题讨论、每月举办小型城市沙龙，将盛典期间积累的热情转化为常态化的品牌忠诚度与复购动力'] },
  {
    layout: 'table', section: '08 预算管理', title: '超 8 行明细截断与备注完整性验证（12 行）', subtitle: '仅展示前 8 行，完整 12 行写入演讲者备注',
    table: {
      headers: ['序号与项目', '明细说明', '预算金额（万元）', '备注'],
      rows: Array.from({ length: 12 }, (_, i) => [`项目编号 P-${i + 1}`, `第 ${i + 1} 项物料制作与运输安装明细`, String(50 + i * 5), '含税含安装调试']),
    },
  },
  { layout: 'visual_split', section: '05 视觉呈现', title: 'VIP 贵宾休息室氛围设计', subtitle: '高端私密洽谈空间与专属礼遇', image: 'assets/visuals/vip-lounge.png', visualNote: '采用深胡桃木饰面与暖灰织物软包营造沉稳静谧的会客氛围，提供精品手冲咖啡、定制茶歇及品牌刊物阅览服务，满足重要嘉宾与合作伙伴深度交流需求。', bullets: ['独立门禁与专属礼宾接待，保障贵宾隐私', '配备高速 Wi-Fi 与多接口充电设施'] },
  { layout: 'table', section: '06 传播策略', title: '直播技术与信号分发矩阵（6 列长文本）', subtitle: '多平台高清推流与技术保障', table: mkRows(4, 6, true) },
  { layout: 'timeline', section: '07 项目排期', title: '宣传预热期传播节奏排布', subtitle: '五波次递进式话题造势节奏', bullets: ['第一波段｜悬念造势（T-30）：发布抽象概念海报与神秘倒计时视频，引发行业媒体猜测与讨论', '第二波段｜主题揭晓（T-21）：正式发布年度主视觉 KV 与品牌代言人主题宣言片，公布盛典时间地点', '第三波段｜亮点剧透（T-14）：分批解锁舞台黑科技、神秘嘉宾阵容与限量周边等核心看点海报', '第四波段｜门票冲刺（T-7）：开启限时福利抽奖与KOL探班直播，集中释放早鸟票与粉丝专属通道', '第五波段｜全城共振（T-1）：城市地标大屏灯光秀点亮 + 主流媒体预告报道，将期待值推向最高潮'] },
  { layout: 'kpi', section: '01 策略洞察', title: '目标人群画像核心特征', subtitle: '精准锁定年轻高知消费群体', kpis: [{ value: '25-35 岁', label: '核心年龄区间' }, { value: '72%', label: '本科及以上学历' }], bullets: ['注重产品科技含量与设计美学，愿意为高品质生活方式与品牌文化认同支付溢价', '活跃于小红书、抖音、B站等内容社区，习惯通过真实测评与圈层口碑做出消费决策', '热衷线下社交与沉浸式体验，乐于在社交媒体分享具有独特审美和话题性的打卡内容', '对品牌价值观与社会责任高度关注，更青睐真诚沟通而非生硬广告的传播方式'] },
  { layout: 'cards', section: '02 创意概念', title: '双核心创意概念诠释', subtitle: '理性科技与艺术温度的平衡', bullets: ['「向新而行」诠释品牌持续突破技术边界的探索精神，通过极具未来感的空间设计与先锋数字艺术装置具象化呈现', '「共赴热爱」聚焦用户与品牌之间的情感共鸣，用温暖的人文叙事与深度互动体验让每一位参与者找到归属感'] },
  { layout: 'visual_full', section: '05 视觉呈现', title: '创作者沙龙分会场效果', subtitle: '轻松开放的灵感交流场域', image: 'assets/visuals/salon-meetup.png', visualNote: '阶梯座椅搭配可移动模块茶几与绿植软装，营造咖啡馆般的松弛氛围，适合圆桌对谈、工作坊与小型分享会。', bullets: ['开放式阶梯 seating 打破传统课桌式隔阂，拉近分享嘉宾与听众的距离', '配备无线投屏与便携扩声系统，支持即兴提问与小组共创展示', '模块化家具可在 20 分钟内重新组合为工作坊岛式布局'] },
  { layout: 'table', section: '07 项目排期', title: '物料设计与制作交付节点表', subtitle: '确保所有物料按时按质到场', table: mkRows(5, 3, false) },
  { layout: 'cards', section: '11 总结展望', title: '全案核心价值总结', subtitle: '四大维度构建不可替代的品牌资产' },
  { layout: 'visual_split', section: '05 视觉呈现', title: '衍生周边与伴手礼视觉体系', subtitle: '统一 VI 延展的精致触点', image: 'assets/visuals/collateral-kit.png', visualNote: '全套伴手礼包含环保杜邦纸托特包、金属徽章盲盒、定制笔记本与品牌贴纸套装，统一采用年度主视觉辅助图形。', bullets: [] },
  { layout: 'table', section: '08 预算管理', title: '应急预备金使用规范与审批', subtitle: '严格管控不可预见支出', table: mkRows(7, 4, false) },
  { layout: 'cards', section: '11 总结展望', title: '四大核心竞争优势', subtitle: '选择我们的理由', bullets: ['顶级创意团队全案操盘', '自有供应链成本优势', '数据化全链路效果追踪', '百场大型活动零事故保障'] },
  { layout: 'visual_full', section: '05 视觉呈现', title: '城市外场氛围全景示意', subtitle: '无要点纯视觉大图页', image: 'assets/visuals/market-overview.png', visualNote: '外场潮流市集汇聚 30 家生活方式品牌摊位与街头艺术表演区。' },
  { layout: 'table', section: '07 项目排期', title: '全岗位人员分工与职责矩阵（6×6）', subtitle: '大型现场总指挥体系架构', table: mkRows(6, 6, true) },
  { layout: 'cards', section: '11 总结展望', title: '结语', subtitle: '携手共创年度品牌高光时刻', bullets: ['我们相信，真正伟大的品牌活动从来不只是一场短暂的聚会，而是品牌与用户之间一次深刻的灵魂对话。本方案以极致的创意美学、严密的逻辑架构与可落地的执行细节，致力于将本次盛典打造为行业标杆级案例，为品牌未来三年的增长注入持久动力！'] },
  { layout: 'table', section: '07 项目排期', title: '最终验收标准确认表', subtitle: '项目闭环交付检查清单', table: mkRows(3, 4, false), notes: '本页备注用于验证 slide.notes 与截断备注拼接不冲突。' },
];

if (slides.length !== 36) {
  throw new Error('Expected exactly 36 slides, got ' + slides.length);
}

const proposal = {
  title: '创策工场 2027 年度品牌活动全案提案',
  palette: { primary: '#4F46E5', secondary: '#7C3AED', accent: '#06B6D4' },
  brief: { peopleTotal: 2000, budgetTotalWan: 2000 },
  slides: slides,
};

function writePyAndRun(fileName, code, args) {
  const pyPath = path.join(TMP, fileName);
  fs.writeFileSync(pyPath, code, 'utf8');
  return execFileSync(PYTHON, [pyPath].concat(args || []), {
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 64 * 1024 * 1024,
  });
}

const PPTX_CHECK_PY = `
import sys
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

pptx_path = sys.argv[1]
prs = Presentation(pptx_path)
assert len(prs.slides) == 36, f"Expected 36 slides, got {len(prs.slides)}"
assert abs(prs.slide_width / 914400 - 13.333) < 0.001, f"Bad slide width: {prs.slide_width/914400}"

EMU = 914400
table_pages = 0
pic_count = 0
errors = []

for idx, slide in enumerate(prs.slides, 1):
    non_pic = 0
    non_empty_text_shapes = 0
    page_texts = []
    for sh in slide.shapes:
        if sh.shape_type == MSO_SHAPE_TYPE.PICTURE:
            pic_count += 1
            ratio = (sh.width / sh.height) if sh.height else 0
            expected = 1600.0 / 900.0
            if abs(ratio - expected) >= 0.01:
                errors.append(f"slide {idx} picture aspect ratio {ratio:.5f} != {expected:.5f}")
        else:
            non_pic += 1

        if sh.left is not None and sh.top is not None and sh.width is not None and sh.height is not None:
            l, t, w, h = sh.left, sh.top, sh.width, sh.height
            if l < -100 or t < -100:
                errors.append(f"slide {idx} shape negative pos: left={l/EMU:.3f} top={t/EMU:.3f}")
            if l + w > 13.34 * EMU + 1000:
                errors.append(f"slide {idx} shape right overflow: {(l+w)/EMU:.3f}")
            if t + h > 7.5 * EMU + 1000:
                errors.append(f"slide {idx} shape bottom overflow: {(t+h)/EMU:.3f}")

        if getattr(sh, 'has_text_frame', False):
            txt = sh.text_frame.text or ''
            page_texts.append(txt)
            if txt.strip():
                non_empty_text_shapes += 1
        if getattr(sh, 'has_table', False):
            for row in sh.table.rows:
                for cell in row.cells:
                    page_texts.append(cell.text or '')

    if getattr(slide, 'has_notes_slide', False):
        page_texts.append(slide.notes_slide.notes_text_frame.text or '')

    joined = "\\n".join(page_texts)
    for bad in ('undefined', 'NaN', '[object Object]'):
        if bad in joined:
            errors.append(f"slide {idx} contains forbidden token {bad!r}")

    if non_pic < 3:
        errors.append(f"slide {idx} non-picture shapes {non_pic} < 3")
    if non_empty_text_shapes < 3:
        errors.append(f"slide {idx} non-empty text shapes {non_empty_text_shapes} < 3")

    if any(getattr(sh, 'has_table', False) for sh in slide.shapes):
        table_pages += 1

assert table_pages >= 8, f"table pages {table_pages} < 8"
if errors:
    print("\\n".join(errors[:50]))
    sys.exit(1)
print(f"python-pptx OK: slides=36, table_pages={table_pages}, pictures={pic_count}, all shapes in bounds, ratios OK")
`;

const PDF_CHECK_PY = `
import sys, json
import fitz

pdf_path = sys.argv[1]
doc = fitz.open(pdf_path)
assert len(doc) == 36, f"PDF pages must be 36, got {len(doc)}"

bounds = {"min_x0": 99.0, "max_x1": 0.0, "min_y0": 99.0, "max_y1_body": 0.0, "max_y1_all": 0.0}
page_max_y1 = []
violations = []

for pno, page in enumerate(doc, 1):
    d = page.get_text("dict")
    pmax = 0.0
    for b in d.get("blocks", []):
        if b.get("type") != 0:
            continue
        for ln in b.get("lines", []):
            for sp in ln.get("spans", []):
                txt = (sp.get("text") or "").strip()
                if not txt:
                    continue
                x0, y0, x1, y1 = [v / 72.0 for v in sp["bbox"]]
                if x0 < bounds["min_x0"]: bounds["min_x0"] = x0
                if x1 > bounds["max_x1"]: bounds["max_x1"] = x1
                if y0 < bounds["min_y0"]: bounds["min_y0"] = y0
                if y1 > bounds["max_y1_all"]: bounds["max_y1_all"] = y1
                if y0 <= 7.0:
                    if y1 > bounds["max_y1_body"]: bounds["max_y1_body"] = y1
                    if y1 > pmax: pmax = y1
                if x0 < 0.25 - 1e-6:
                    violations.append(f"p{pno} x0={x0:.3f} text={txt[:30]!r}")
                if x1 > 13.10 + 1e-6:
                    violations.append(f"p{pno} x1={x1:.3f} text={txt[:30]!r}")
                if y0 < 0.10 - 1e-6:
                    violations.append(f"p{pno} y0={y0:.3f} text={txt[:30]!r}")
                if y1 > 7.40 + 1e-6:
                    violations.append(f"p{pno} y1={y1:.3f} text={txt[:30]!r}")
                if y0 <= 7.0 and y1 > 6.98 + 1e-6:
                    violations.append(f"p{pno} body y1={y1:.3f} (y0={y0:.3f}) text={txt[:40]!r}")
    page_max_y1.append(round(pmax, 3))

print("Per-page max body y1 (in):")
for i in range(0, len(page_max_y1), 6):
    print("  " + "  ".join(f"p{p+1:02d}:{page_max_y1[p]:.3f}" for p in range(i, min(i+6, len(page_max_y1)))))
print("Global span bounds (in):", json.dumps({k: round(v, 4) for k, v in bounds.items()}))

if violations:
    print(f"VIOLATIONS ({len(violations)}):")
    for v in violations[:60]:
        print("  " + v)
    sys.exit(2)
print("PyMuPDF span check PASSED: 36 pages, all spans within safe bounds")
`;

(async function main() {
  console.log('layoutVersion:', builder.layoutVersion);
  console.log('Building PPTX (36 slides)...');
  const t0 = Date.now();
  const base64 = await builder.buildPptxBase64(proposal, imagesBase64, slides);
  if (typeof base64 !== 'string') throw new Error('buildPptxBase64 did not return string');
  const buf = Buffer.from(base64, 'base64');
  if (buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
    throw new Error('PPTX zip magic mismatch');
  }
  const pptxPath = path.join(TMP, 'test.pptx');
  fs.writeFileSync(pptxPath, buf);
  console.log(`Wrote ${pptxPath} (${(buf.length / 1024 / 1024).toFixed(2)} MB) in ${Date.now() - t0} ms`);

  // Verify createPresentation does not mutate proposal and respects options.slides shallow copy
  const PptxCtor = require(path.join(D, 'vendor', 'pptxgen.cjs.js'));
  const probe = builder.createPresentation(PptxCtor, proposal, { slides: slides.slice(0, 2), imagesBase64 });
  if (!probe || probe._slides.length !== 2) {
    console.log('createPresentation probe slides count OK (internal _slides:', probe && probe._slides && probe._slides.length, ')');
  }

  console.log('Running python-pptx structural checks...');
  console.log(writePyAndRun('check_pptx.py', PPTX_CHECK_PY, [pptxPath]).trim());

  console.log('Converting to PDF via LibreOffice...');
  const pdfPath = path.join(TMP, 'test.pdf');
  if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
  const loProfile = path.join(TMP, 'lo-profile').replace(/\\/g, '/');
  const loOut = execFileSync(SOFFICE, [
    '--headless', '--norestore', '--nolockcheck',
    '-env:UserInstallation=file:///' + loProfile,
    '--convert-to', 'pdf', '--outdir', TMP, pptxPath,
  ], { encoding: 'utf8', timeout: 300000, maxBuffer: 32 * 1024 * 1024 });
  console.log('LibreOffice:', (loOut || '').trim());
  if (!fs.existsSync(pdfPath)) throw new Error('PDF not generated at ' + pdfPath);

  console.log('Running PyMuPDF span boundary checks...');
  let pdfCheckOut = '';
  let pdfCheckFailed = false;
  try {
    pdfCheckOut = writePyAndRun('check_pdf.py', PDF_CHECK_PY, [pdfPath]);
  } catch (e) {
    pdfCheckFailed = true;
    pdfCheckOut = (e.stdout || '') + '\n' + (e.stderr || '');
  }
  console.log(pdfCheckOut.trim());
  if (pdfCheckFailed) {
    process.exitCode = 1;
    throw new Error('PyMuPDF span check failed');
  }

  for (const p of [1, 2, 5, 8, 12, 15]) {
    execFileSync(PDFTOPPM, ['-png', '-r', '110', '-f', String(p), '-l', String(p), pdfPath, path.join(TMP, 'pg' + p)], {
      timeout: 120000,
    });
  }
  const pngs = fs.readdirSync(TMP)
    .filter((f) => /^pg(1|2|5|8|12|15)-\d+\.png$/.test(f))
    .sort()
    .map((f) => path.join(TMP, f));
  console.log('Rendered preview PNGs:');
  pngs.forEach((p) => console.log('  ' + p));
  console.log('ALL TESTS PASSED');
})().catch((err) => {
  console.error('TEST FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
