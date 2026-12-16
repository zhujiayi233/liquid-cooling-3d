/* app.js: panel, tabs, grid-view analysis, validation and source tables. */
{
const $ = s => document.querySelector(s);
const L = window.LC, SC = window.LCScene;
const f0 = x => Math.round(x).toLocaleString('zh-CN'), f1 = x => (Math.round(x * 10) / 10).toFixed(1), f2 = x => x.toFixed(2), f3 = x => x.toFixed(3);
const tcss = SC ? SC.tcss : () => 'inherit';
const srcIds = Object.keys(L.SOURCES);
const cite = k => `<a class="ref" href="#src-${k}">[${srcIds.indexOf(k) + 1}]</a>`;

/* ---------- the four 3D modes ---------- */
const MODES = [
{ id: 'cold-plate', name: '冷板式',
  lead: '冷却液在贴着芯片的铜冷板里流动，不接触任何电子元件。热量依次穿过导热材料和冷板金属，被流过微通道的液体吸走，再顺着管路送去机柜的分液器和 CDU。这台服务器有两颗 GPU，冷板串联。',
  path: ['GPU 芯片', '导热界面材料', '铜冷板', '微通道里的冷却液', '机柜分液器', 'CDU 换热', '室外冷源'],
  pros: ['服务器结构改动小，可以沿用现有机柜', '目前最成熟、应用最广的液冷方式', '可用 30–45°C 的温水，容易实现自然冷却'],
  cons: ['只冷却 CPU、GPU 等大热源，内存、电源等仍需部分风冷', '接头多，需要漏液检测和可靠的快接头'],
  sl: [{ k: 'p', n: '单颗 GPU 功率', min: 200, max: 1200, st: 50, v: 700, u: 'W' }, { k: 'q', n: '冷却液流量（每台服务器）', min: 0.3, max: 4, st: 0.1, v: 2.1, u: 'L/min' }, { k: 't', n: '进液温度', min: 20, max: 45, st: 1, v: 35, u: '°C' }],
  calc: L.coldPlate,
  reads: (v, R) => [['GPU 1 冷板底面', f0(R.tb1), '°C', R.tb1], ['GPU 2 冷板底面', f0(R.tb2), '°C', R.tb2], ['出液温度', f1(R.tout), '°C', R.tout], ['每 kW 流量', f2(R.lpmkw), 'L/min']],
  formula: (v, R) => `每块冷板让液体升温 ΔT = P ÷ (ṁ·cp) = ${v.p} W ÷ (${f3(R.m)} kg/s × 3970 J/(kg·K)) ≈ ${f1(R.d)}°C；冷板热阻 R = 0.019 × ${v.q}^−0.41 ≈ ${f3(R.R)} K/W`,
  note: '冷板底面温度约等于芯片盖板温度；芯片结温还要再加上芯片内部的热阻，厂商没有公开。',
  msg(v, R) {
    if (R.extrap) return ['w', '流量超出实测曲线的范围（0.3–3 L/min），冷板热阻是外推值。'];
    if (R.lpmkw < 1.5) return ['w', `每 kW 只有 ${f2(R.lpmkw)} L/min，低于 CoolIT 建议的 1.5 L/min：液体升温过快，第二块冷板吃到的液体更热。`];
    return ['', `GPU 2 用的是被 GPU 1 加热过的液体，所以比 GPU 1 高 ${f1(R.d)}°C，这是冷板串联的代价。`];
  } },
{ id: 'single-phase', name: '单相浸没式',
  lead: '整台服务器竖着泡在不导电的冷却液里（常见合成油或碳氢类液体）。液体始终是液态，被芯片加热后向上流动，从槽顶流出，经换热器降温后再从槽底送回。',
  path: ['芯片和散热鳍片', '周围的冷却液', '槽顶出液', '换热器（CDU）', '一次侧冷却水'],
  pros: ['所有元件都泡在液体里，不用风扇，几乎无噪音', '温度分布均匀，没有局部热点', '同样能用温水，适合自然冷却'],
  cons: ['冷却液比热低、更黏，高功率芯片要靠散热鳍片和大流量', '需要专用槽体，承重和运维方式都要改', '线缆、标签、胶等材料要验证和冷却液兼容'],
  sl: [{ k: 'p', n: '单台服务器功率', min: 0.5, max: 4, st: 0.1, v: 2, u: 'kW' }, { k: 'q', n: '槽内循环流量', min: 20, max: 200, st: 5, v: 80, u: 'L/min' }, { k: 't', n: '进液温度', min: 25, max: 45, st: 1, v: 35, u: '°C' }],
  calc: L.singlePhase,
  reads: (v, R) => [['芯片温度（示意）', f0(R.tj), '°C', R.tj], ['出液温度', f1(R.tout), '°C', R.tout], ['液体温升', f1(R.d), '°C'], ['整槽散热量', f1(R.tot / 1000), 'kW']],
  formula: (v, R) => `槽内液体温升 = ${f1(R.tot / 1000)} kW ÷ (${f3(R.m)} kg/s × 2000 J/(kg·K)) ≈ ${f1(R.d)}°C`,
  note: '冷却液物性取自厂商数据表；芯片到液体的热阻没有可比的公开数据，芯片温度只作示意。',
  msg(v, R) {
    if (R.tj > 90) return ['w', '芯片温度偏高：单相浸没对高功率芯片比较吃力，需要加大流量、强化散热鳍片，或改用冷板或两相方案。'];
    return ['', '油类冷却液的比热只有水的一半左右，而且更黏，所以带走同样的热量需要更大的流量。'];
  } },
{ id: 'two-phase', name: '两相浸没式',
  lead: '冷却液沸点很低（这里以沸点 49°C 的氟化液为例）。芯片表面让它直接沸腾，液体变成蒸气时吸收潜热；蒸气上升碰到顶部的冷凝盘管，凝结成液滴落回槽里。槽内液体的循环不需要泵。',
  path: ['芯片表面', '沸腾吸收潜热', '蒸气上升', '冷凝盘管', '冷却水带走热量', '液滴回落'],
  pros: ['靠相变潜热传热，芯片温度基本被锁在沸点附近', '槽内不需要泵，也没有流量分配问题', '温度均匀，散热能力强'],
  cons: ['氟化液价格高；3M 已于 2025 年底退出 PFAS 生产', '槽体要密封，防止蒸气逸出', '热流密度超过沸腾表面的上限会出现膜态沸腾，温度骤升'],
  sl: [{ k: 'p', n: '单颗芯片功率', min: 200, max: 1400, st: 50, v: 700, u: 'W' }, { k: 'a', n: '沸腾散热面积', min: 20, max: 120, st: 5, v: 60, u: 'cm²' }, { k: 'q', n: '冷凝水流量', min: 5, max: 80, st: 1, v: 30, u: 'L/min' }, { k: 't', n: '冷凝水进水温度', min: 10, max: 45, st: 1, v: 30, u: '°C' }],
  calc: L.twoPhase,
  reads: (v, R) => [['芯片表面温度', f0(R.tj), '°C', R.tj], ['槽内沸点', f1(R.Tsat), '°C', R.Tsat], ['表面热流密度', f1(R.flux), 'W/cm²'], ['蒸发量', f0(R.vap), 'g/s']],
  formula: (v, R) => `蒸发量 = 散热量 ÷ 汽化潜热 = ${f1(R.tot / 1000)} kW ÷ 88 kJ/kg ≈ ${f0(R.vap)} g/s；热流密度 = ${v.p} W ÷ ${v.a} cm² ≈ ${f1(R.flux)} W/cm²`,
  note: '沸点和潜热取自 3M Novec 649 数据表，热流上限取 OCP 论文中平面铜表面的约 15 W/cm²；沸腾换热系数和冷凝盘管能力是假设值。',
  msg(v, R) {
    if (R.film) return ['w', `表面热流 ${f1(R.flux)} W/cm²，超过平面铜表面约 15 W/cm² 的实用上限：芯片表面会被蒸气膜包住，换热急剧变差。要么加大沸腾面积，要么用强化沸腾表面。`];
    if (R.cond) return ['w', `冷凝能力不足：蒸气来不及凝结，槽内压力升高，沸点被抬到约 ${f1(R.Tsat)}°C。加大冷凝水流量或降低进水温度。`];
    return ['', `只要液体在沸腾，芯片表面温度就被钉在沸点附近；把面积从 ${v.a} cm² 调小，看看热流密度什么时候越过上限。`];
  } },
{ id: 'system', name: '整体冷却回路',
  lead: '不论哪种液冷，热量最终都要排到室外。机房内的二次侧回路把热量从机柜带到 CDU；CDU 里的板式换热器把热交给一次侧回路，两路液体不混合；一次侧再把热送到室外的干冷器，散进空气。',
  path: ['服务器', '二次侧回路', 'CDU 板式换热器', '一次侧回路', '干冷器或冷却塔', '室外空气'],
  pros: ['设施水温度高，一年中大部分时间只靠室外空气就能冷却', '省掉大部分压缩机制冷，这是液冷 PUE 低的主要原因', '回水温度高，可以回收余热用于供暖'],
  cons: ['室外太热时要靠喷淋或冷机补充', '二次侧的水质、过滤和压力要严格控制', '泵和管路要做冗余，避免单点故障'],
  sl: [{ k: 'p', n: '机柜功率', min: 20, max: 140, st: 5, v: 120, u: 'kW' }, { k: 'q', n: '二次侧流量', min: 30, max: 300, st: 5, v: 180, u: 'L/min' }, { k: 't', n: '室外温度', min: -10, max: 40, st: 1, v: 25, u: '°C' }, { k: 'w', n: 'ASHRAE 设施水等级', opts: [32, 40, 45], lbl: ['W32', 'W40', 'W45'], v: 0, u: '' }],
  calc: L.loop,
  reads: (v, R) => [['二次侧供液', f1(R.Ts), '°C', R.Ts], ['二次侧回液', f1(R.Tr), '°C', R.Tr], ['一次侧供水', f1(R.Tp), '°C', R.Tp], ['改用风冷需要的风量', f0(R.air), 'm³/h']],
  formula: (v, R) => `机柜温升 = ${v.p} kW ÷ (${f2(R.m)} kg/s × 3970 J/(kg·K)) ≈ ${f1(R.d)}°C；同样的热量，空气（温升 12°C）要吹约 ${f0(R.air)} m³/h，液体只要 ${v.q} L/min。`,
  note: '默认值取 GB200 NVL72 级别的机柜（约 120 kW）。干冷器和 CDU 的换热端差（5 K、3 K）是假设值。',
  msg(v, R) {
    if (!R.free) return ['w', `室外 ${v.t}°C 时，干冷器出水做不到 W${v.w} 要求的 ${v.w}°C 以下，需要开喷淋或冷机补充制冷。`];
    return ['', `室外 ${v.t}°C：只靠室外空气就能满足 W${v.w}（设施水不高于 ${v.w}°C），不用压缩机。`];
  } }
];
const S = {}; MODES.forEach(m => { S[m.id] = {}; m.sl.forEach(s => (S[m.id][s.k] = s.v)); });
let M = MODES[0], R = null;
const vals = m => { const o = {}; m.sl.forEach(s => (o[s.k] = s.opts ? s.opts[S[m.id][s.k]] : S[m.id][s.k])); return o; };
const show = (m, s) => (s.opts ? s.lbl[S[m.id][s.k]] : S[m.id][s.k] + ' ' + s.u);

let scene = null;
function renderReads() {
  const v = vals(M); R = M.calc(v);
  $('#mReads').innerHTML = M.reads(v, R).map(r => `<div><span>${r[0]}</span><b${r[3] !== undefined ? ` style="color:${tcss(r[3])}"` : ''}>${r[1]}</b><small>${r[2]}</small></div>`).join('');
  $('#mF').textContent = M.formula(v, R);
  const g = M.msg(v, R), el = $('#mMsg'); el.className = 'msg' + (g[0] ? ' w' : ''); el.textContent = g[1];
  M.sl.forEach(s => ($('#o-' + s.k).textContent = show(M, s)));
  if (scene) scene.setState(v, R);
}
function renderPanel() {
  $('#mName').textContent = M.name; $('#mLead').textContent = M.lead; $('#mNote').textContent = M.note;
  $('#mPath').innerHTML = M.path.map(x => `<li>${x}</li>`).join('');
  $('#mPro').innerHTML = M.pros.map(x => `<li>${x}</li>`).join('');
  $('#mCon').innerHTML = M.cons.map(x => `<li>${x}</li>`).join('');
  $('#mSl').innerHTML = M.sl.map(s => `<label class="sl" for="r-${M.id}-${s.k}"><span>${s.n}</span><b id="o-${s.k}"></b><input type="range" id="r-${M.id}-${s.k}" data-k="${s.k}" min="${s.opts ? 0 : s.min}" max="${s.opts ? s.opts.length - 1 : s.max}" step="${s.opts ? 1 : s.st}" value="${S[M.id][s.k]}"></label>`).join('');
  $('#mSl').querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { S[M.id][inp.dataset.k] = +inp.value; renderReads(); }));
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === M.id));
  renderReads();
}
function setMode(id) {
  M = MODES.find(x => x.id === id) || MODES[0];
  renderPanel();
  if (scene) scene.setMode(M.id, vals(M), R);
}

/* ---------- grid view ---------- */
const G = { cap: 10, city: 'gz', type: 'train', dT: 7, tank: 300, target: 30, capt: 80, cop: 4, hi: 45 };
const GS = [
  ['g-cap', 'cap', v => v + ' MW'], ['g-dT', 'dT', v => v + ' K'], ['g-tank', 'tank', v => f0(v) + ' m³'], ['g-target', 'target', v => v + ' 分钟'],
  ['g-capt', 'capt', v => v + '%'], ['g-cop', 'cop', v => (+v).toFixed(1)], ['g-hi', 'hi', v => v + ' W/m²']
];
let LCV = null;
function renderGrid() {
  GS.forEach(([id, k, fmt]) => ($('#' + id + '-o').textContent = fmt(G[k])));
  document.querySelectorAll('[data-city]').forEach(b => b.setAttribute('aria-pressed', b.dataset.city === G.city));
  document.querySelectorAll('[data-type]').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === G.type));
  const lc = LCV = L.loadCurve({ cap: G.cap, city: G.city, type: G.type }), city = L.CITIES[G.city];
  const dPk = lc.pkA.air - lc.pkL.liq, pct = dPk / lc.pkA.air * 100;
  $('#gFind').textContent = `${city.name}：液冷数据中心的用电高峰是 ${f1(lc.pkL.liq)} MW，比风冷低 ${f1(dPk)} MW（${f0(pct)}%）`;
  $('#gKpi').innerHTML = [
    ['液冷峰值负荷', f1(lc.pkL.liq), 'MW', `${lc.pkL.h} 时`], ['风冷峰值负荷', f1(lc.pkA.air), 'MW', `${lc.pkA.h} 时`],
    ['液冷平均 PUE', f2(lc.pueL), '', `风冷 ${f2(lc.pueA)}`], ['液冷日用电', f0(lc.liqMWh), 'MWh', `省 ${f0(lc.airMWh - lc.liqMWh)} MWh`],
    ['液冷负荷率', f0(lc.lfL * 100), '%', '日均 ÷ 峰值']
  ].map(k => `<div><span>${k[0]}</span><b>${k[1]}</b><small>${k[2]}</small><em>${k[3]}</em></div>`).join('');
  const T = lc.rows.map(r => r.T), tMax = Math.max(...T);
  const pkChill = L.overhead('liquid', tMax).chill;
  $('#gTxt').textContent = (pkChill > 0
    ? `午后气温最高约 ${f1(tMax)}°C，干冷器出水超过 W32 的 32°C 上限，液冷也要开冷机补冷，所以 PUE 在午后升高。`
    : `全天气温不超过 ${f1(tMax)}°C，干冷器出水一直低于 W32 的 32°C 上限，液冷全天自然冷却，不开冷机。`)
    + (() => {
      const sw = k => Math.max(...lc.rows.map(r => r[k])) - Math.min(...lc.rows.map(r => r[k])), sL = sw('liq'), sA = sw('air');
      return sL > sA * 1.5
        ? ` 液冷负荷反而对气温更敏感：日内波动 ${f1(sL)} MW，风冷只有 ${f1(sA)} MW。省下的电主要在夜间，午后高峰只低 ${f0(pct)}%，电网侧的峰值容量省得不多。`
        : (G.type === 'train' ? ' 训练负荷全天平稳，负荷率高，对电网来说是一块又大又平的基荷。' : ' 推理负荷白天高、夜里低，峰谷主要来自业务量，冷却只是叠加在上面。');
    })();
  $('#gTable').innerHTML = '<thead><tr><th>时刻</th><th>气温 °C</th><th>IT MW</th><th>液冷 MW</th><th>风冷 MW</th><th>液冷 PUE</th></tr></thead><tbody>'
    + lc.rows.map(r => `<tr><td>${r.h}:00</td><td>${f1(r.T)}</td><td>${f1(r.it)}</td><td>${f1(r.liq)}</td><td>${f1(r.air)}</td><td>${f2(r.pueL)}</td></tr>`).join('') + '</tbody>';
  drawChart();

  /* demand response at the liquid-cooled peak hour */
  const pk = lc.pkL, vLoop = G.cap * L.C.loopVolPerMW;
  const dr = L.demandResponse({ it: pk.it, plant: pk.plantL, vLoop, vTank: G.tank, dT: G.dT, target: G.target });
  const aPlant = pk.it * L.overhead('air', pk.T).plant;
  $('#drKpi').innerHTML = [
    ['峰时可关掉的冷却设备', f2(dr.shedMW), 'MW', `占峰值负荷 ${f1(dr.shedMW / pk.liq * 100)}%`],
    ['只靠回路里的冷却液', dr.minLoop < 2 ? f0(dr.secLoop) : f1(dr.minLoop), dr.minLoop < 2 ? '秒' : '分钟', `回路约 ${f0(vLoop)} m³`],
    ['加上蓄冷罐', f1(dr.minAll), '分钟', `削减 ${f2(dr.shedMWh)} MWh`],
    [`撑满 ${G.target} 分钟需要蓄冷罐`, f0(dr.tankNeed), 'm³', `允许温升 ${G.dT} K`]
  ].map(k => `<div><span>${k[0]}</span><b>${k[1]}</b><small>${k[2]}</small><em>${k[3]}</em></div>`).join('');
  const mx = Math.max(G.target, dr.minAll, 1) * 1.08;
  $('#drBars').innerHTML = [['只靠回路冷却液', dr.minLoop, ''], ['回路 + 蓄冷罐', dr.minAll, ''], ['目标时长', G.target, 'a']]
    .map(b => `<div class="rng"><span>${b[0]}</span><div><i class="${b[2]}" style="left:0;width:${Math.max(0.6, b[1] / mx * 100)}%"></i><em style="left:${Math.min(b[1] / mx * 100 + 1.5, 78)}%">${f1(b[1])} 分钟</em></div></div>`).join('');
  $('#drTxt').textContent = `冷却液本身的热惯性只够撑 ${dr.minLoop < 2 ? f0(dr.secLoop) + ' 秒' : f1(dr.minLoop) + ' 分钟'}：${f0(vLoop)} m³ 的回路水升温 ${G.dT} K 吸收的热量，抵不上 ${f1(pk.it)} MW 的 IT 发热。要真正参与需求响应，需要配约 ${f0(dr.tankNeed)} m³ 的蓄冷罐，或者从负荷侧降低算力。` + (aPlant - dr.shedMW > 0.3 * aPlant
    ? `另外，液冷的冷却电耗本来就低，峰时能关掉的只有 ${f2(dr.shedMW)} MW，风冷同一时刻约 ${f2(aPlant)} MW。`
    : `这时液冷也在用冷机补冷，峰时能关掉 ${f2(dr.shedMW)} MW，和风冷同一时刻的约 ${f2(aPlant)} MW 差不多。`);

  /* heat recovery at the day's average IT load */
  const itAvg = lc.itMWh / 24, hr = L.heatRecovery({ it: itAvg, cap: G.capt / 100, cop: G.cop, hi: G.hi, home: 100, hours: 2880 });
  $('#hrSteps').innerHTML = [
    ['IT 平均负荷', f1(itAvg) + ' MW', '全部变成热'], ['液冷带走的余热', f1(hr.q) + ' MW', `约 45°C，占 ${G.capt}%`],
    ['热泵耗电', f1(hr.el) + ' MW', `COP ${(+G.cop).toFixed(1)}`], ['可供热量', f1(hr.out) + ' MW', '约 70°C，进热网'],
    ['可供暖面积', f1(hr.area / 1e4) + ' 万 m²', `约 ${f0(hr.homes)} 户`]
  ].map(s => `<li><span>${s[0]}</span><b>${s[1]}</b><em>${s[2]}</em></li>`).join('');
  $('#hrTxt').textContent = `按供暖季 2,880 小时（约 4 个月）算，一年可供热约 ${f0(hr.gwh * 1000)} MWh。热泵的耗电 ${f1(hr.el)} MW 会成为新的电力负荷，而且出现在冬季，和数据中心自身负荷叠加。`;
}

/* 24 h load chart: one axis (MW), two series, direct labels at line ends, crosshair tooltip */
function drawChart() {
  const svg = $('#lcChart'), W = svg.clientWidth, H = 310, pad = { l: 44, r: 96, t: 26, b: 30 }, rows = LCV.rows;
  if (!W) return;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  /* a line chart shows change, so the axis starts just below the lowest value instead of at zero */
  const hi = Math.max(...rows.map(r => r.air)), lo = Math.min(...rows.map(r => r.liq)), span = hi - lo || hi * 0.1;
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20].find(s => span * 1.4 / s <= 6) || 50;
  const ymin = Math.max(0, Math.floor((lo - span * 0.2) / step) * step), ymax = Math.ceil((hi + span * 0.2) / step) * step;
  const dg = step < 1 ? 1 : 0;
  const x = h => pad.l + h / 23 * (W - pad.l - pad.r), y = v => H - pad.b - (v - ymin) / (ymax - ymin) * (H - pad.t - pad.b);
  let g = '';
  for (let v = ymin; v <= ymax + 1e-9; v += step) g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${v.toFixed(dg)}</text>`;
  for (let h = 0; h < 24; h += 3) g += `<text x="${x(h)}" y="${H - 8}" text-anchor="middle" class="ax">${h}:00</text>`;
  g += `<text x="${pad.l - 8}" y="11" text-anchor="end" class="ax">MW</text>`;
  const line = k => rows.map((r, i) => (i ? 'L' : 'M') + x(r.h).toFixed(1) + ' ' + y(r[k]).toFixed(1)).join('');
  g += `<path d="${line('air')}" class="s2"/><path d="${line('liq')}" class="s1"/>`;
  const la = rows[23], ya = y(la.air), yl = y(la.liq), sep = Math.max(16, Math.abs(ya - yl)), mid = (ya + yl) / 2;
  const yA = ya < yl ? mid - sep / 2 : mid + sep / 2, yL = ya < yl ? mid + sep / 2 : mid - sep / 2;
  g += `<line x1="${x(23) + 4}" x2="${x(23) + 14}" y1="${yA}" y2="${yA}" class="s2"/><text x="${x(23) + 18}" y="${yA + 4}" class="lbl">风冷 ${f1(la.air)}</text>`;
  g += `<line x1="${x(23) + 4}" x2="${x(23) + 14}" y1="${yL}" y2="${yL}" class="s1"/><text x="${x(23) + 18}" y="${yL + 4}" class="lbl">液冷 ${f1(la.liq)}</text>`;
  g += `<g id="hov" style="display:none"><line id="hx" y1="${pad.t}" y2="${H - pad.b}" class="hx"/><circle id="hd2" r="5" class="d2"/><circle id="hd1" r="5" class="d1"/></g>`;
  g += `<rect x="${pad.l}" y="${pad.t}" width="${W - pad.l - pad.r}" height="${H - pad.t - pad.b}" fill="transparent" id="hit"/>`;
  svg.innerHTML = g;
  const tip = $('#tip'), hov = svg.querySelector('#hov');
  const move = e => {
    const b = svg.getBoundingClientRect(), px = e.clientX - b.left, h = Math.round((px - pad.l) / (W - pad.l - pad.r) * 23);
    if (h < 0 || h > 23) return;
    const r = rows[h];
    hov.style.display = ''; svg.querySelector('#hx').setAttribute('x1', x(h)); svg.querySelector('#hx').setAttribute('x2', x(h));
    svg.querySelector('#hd1').setAttribute('cx', x(h)); svg.querySelector('#hd1').setAttribute('cy', y(r.liq));
    svg.querySelector('#hd2').setAttribute('cx', x(h)); svg.querySelector('#hd2').setAttribute('cy', y(r.air));
    tip.innerHTML = `<b>${h}:00 · ${f1(r.T)}°C</b><span><i class="k1"></i>液冷 ${f1(r.liq)} MW · PUE ${f2(r.pueL)}</span><span><i class="k2"></i>风冷 ${f1(r.air)} MW · PUE ${f2(r.pueA)}</span><span>IT ${f1(r.it)} MW</span>`;
    tip.style.display = 'block';
    const tw = tip.offsetWidth, left = x(h) + 14 + tw > W ? x(h) - 14 - tw : x(h) + 14;
    tip.style.left = left + 'px'; tip.style.top = Math.max(0, y(r.air) - 20) + 'px';
  };
  const hit = svg.querySelector('#hit');
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { hov.style.display = 'none'; tip.style.display = 'none'; });
}

/* ---------- validation, comparison, sources ---------- */
function renderStatic() {
  $('#valTable').innerHTML = '<thead><tr><th>校核项</th><th>模型</th><th>公开数据</th><th>来源</th><th>说明</th></tr></thead><tbody>'
    + L.validation().map(r => `<tr><td>${r.k}</td><td>${r.model.toFixed(r.dig)} ${r.unit}</td><td>${typeof r.ref === 'number' ? r.ref + ' ' + r.unit : r.ref + ' ' + r.unit}</td><td>${cite(r.src)}</td><td>${r.note || (Math.abs(r.model - r.ref) / r.ref < 0.1 ? '误差小于 10%' : '')}</td></tr>`).join('') + '</tbody>';
  const typ = { spec: '规格 / 标准', measured: '公开实测', textbook: '物性常数', assumed: '假设' };
  $('#parTable').innerHTML = '<thead><tr><th>参数</th><th>取值</th><th>类型</th><th>来源与说明</th></tr></thead><tbody>'
    + L.PARAMS.map(p => `<tr${p.type === 'assumed' ? ' class="as"' : ''}><td>${p.name}</td><td>${p.v}</td><td>${typ[p.type]}</td><td>${(p.src || []).map(cite).join(' ')} ${p.note || ''} ${(p.src2 || []).map(cite).join(' ')}</td></tr>`).join('') + '</tbody>';
  $('#srcList').innerHTML = srcIds.map(k => `<li id="src-${k}"><a href="${L.SOURCES[k].u}" target="_blank" rel="noopener">${L.SOURCES[k].t}</a></li>`).join('');
  document.querySelectorAll('[data-cite]').forEach(e => (e.innerHTML = e.dataset.cite.split(' ').map(cite).join(' ')));
  const ul = L.loadCurve({ cap: 10, city: 'ul', type: 'train' }), gz = L.loadCurve({ cap: 10, city: 'gz', type: 'train' });
  const pue = [['全球平均（2024 调查）', 1.56, 'a', 'uptime'], ['中国新建大型数据中心要求', 1.25, 'a', 'policy2024'], ['国家枢纽节点要求', 1.2, 'a', 'policy2024'],
    ['本模型：广州 7 月风冷', gz.pueA, ''], ['本模型：广州 7 月液冷', gz.pueL, ''], ['本模型：乌兰察布 7 月液冷', ul.pueL, '']];
  $('#pueBars').innerHTML = pue.map(p => `<div class="rng"><span>${p[0]} ${p[3] ? cite(p[3]) : ''}</span><div><i class="${p[2]}" style="left:0;width:${(p[1] - 1) / 0.7 * 100}%"></i><em style="left:${(p[1] - 1) / 0.7 * 100 + 2}%">${p[2] ? '≤ ' : ''}${f2(p[1])}</em></div></div>`).join('').replace('≤ 1.56', '1.56');
}

/* ---------- wiring ---------- */
renderPanel(); renderStatic();
GS.forEach(([id, k]) => { const e = $('#' + id); e.value = G[k]; e.addEventListener('input', () => { G[k] = +e.value; renderGrid(); }); });
document.querySelectorAll('[data-city]').forEach(b => b.addEventListener('click', () => { G.city = b.dataset.city; renderGrid(); }));
document.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => { G.type = b.dataset.type; renderGrid(); }));
renderGrid();
const chartRO = new ResizeObserver(() => LCV && drawChart()); chartRO.observe($('#lcChart'));

scene = SC ? SC.init({ view: $('#view'), cv: $('#cv'), lbBox: $('#labels') }) : null;
if (!scene) { $('#hud').textContent = '3D 引擎没有加载成功，请刷新页面。下面的计算和分析不受影响。'; }
else {
  $('#hud').textContent = '拖动旋转 · 滚轮或双指缩放 · 右键平移';
  const rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let running = !rm; const pb = $('#pause'); pb.textContent = running ? '暂停' : '播放'; scene.setRunning(running);
  pb.addEventListener('click', () => { running = !running; pb.textContent = running ? '暂停' : '播放'; scene.setRunning(running); });
}
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => { if (b.dataset.m !== M.id) { setMode(b.dataset.m); try { history.replaceState(null, '', '#' + b.dataset.m); } catch (e) {} } }));
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== M.id && MODES.some(x => x.id === h)) setMode(h); });
const h0 = location.hash.slice(1); setMode(MODES.some(x => x.id === h0) ? h0 : 'cold-plate');
}
