/* physics.js: all of the model's calculations.
   Pure functions: no DOM, no three.js, so they can be tested on their own (tests/index.html).
   Every parameter is tagged with its type:
     spec      datasheet or standard value
     measured  published measurement
     textbook  standard physical property
     assumed   this project's own assumption; shown on the page and adjustable where it matters */
(function (root) {
'use strict';

const SOURCES = {
  storagereview: { t: 'StorageReview: MSI XpertStation WS300 thermals (GB300 cold-plate resistance vs flow)', u: 'https://www.storagereview.com/review/msi-xpertstation-ws300-thermals-why-a-1300w-gb300-does-not-throttle-on-a-desk' },
  coolit:   { t: 'CoolIT Systems: 4000 W single-phase coldplate technical brief (1.5 L/min per kW guideline)', u: 'https://www.coolitsystems.com/wp-content/uploads/2025/03/4000W-coldplate-Technical-Brief-f-1.pdf' },
  etbPG:    { t: 'Engineering ToolBox: propylene glycol based heat-transfer fluids', u: 'https://engineeringtoolbox.com/propylene-glycol-d_363.html' },
  lubrizol: { t: 'Lubrizol: CompuZol immersion fluids, typical properties', u: 'https://lubrizol.com/Thermal-Management/Immersion-Cooling/Compuzol-Immersion-Fluid-Solution' },
  fuchs:    { t: 'FUCHS: RENOLIN FECC single-phase immersion cooling fluids', u: 'https://www.fuchs.com/us/en/single-phase-immersion-cooling-fluids/' },
  novec649: { t: '3M Novec 649 Engineered Fluid, product information', u: 'https://multimedia.3m.com/mws/media/569865O/3m-novec-engineered-fluid-649.pdf' },
  pfas:     { t: '3M: exit from PFAS manufacturing (completed end of 2025)', u: 'https://news.3m.com/3M-announces-exit-from-PFAS-manufacturing' },
  ocp2p:    { t: 'Open Compute Project, Global Summit paper 9128: two-phase immersion boiling surfaces', u: 'https://www.opencompute.org/documents/9128-global26-paper/' },
  ashraeW:  { t: 'Upsite: ASHRAE Thermal Guidelines 5th edition, liquid-cooling classes W17 to W+', u: 'https://www.upsite.com/blog/major-changes-to-ashraes-fifth-edition-of-thermal-guidelines-part-3-liquid-cooling-chapter-updates/' },
  nvl72:    { t: 'NVIDIA DGX GB200 user guide, hardware: rack power about 120 kW', u: 'https://docs.nvidia.com/dgx/dgxgb200-user-guide/hardware.html' },
  reg:      { t: 'The Register: a closer look at the 120 kW DGX GB200 NVL72 rack', u: 'https://www.theregister.com/on-prem/2024/03/21/a-closer-look-at-nvidias-120kw-dgx-gb200-nvl72-rack-system/912087' },
  alliance: { t: 'Alliance Chemical (coolant vendor): GB200 coolant flow specs', u: 'https://alliancechemical.com/blogs/articles/gpu-thermal-density-b200-gb200-coolant-flow-specs' },
  uptime:   { t: 'Uptime Institute Global Data Center Survey 2024', u: 'https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/2024.GlobalDataCenterSurvey.Report.pdf' },
  regDensity: { t: 'The Register (2025): Uptime survey, average rack density 6.8 kW in 2024', u: 'https://www.theregister.com/2025/08/03/capacity_planning_concern_datacenter_ops/' },
  policy2024: { t: '国家发展改革委等：数据中心绿色低碳发展专项行动计划（2024 年 7 月）', u: 'https://www.gov.cn/zhengce/zhengceku/202407/P020240724272072479001.pdf' },
  gzClimate: { t: 'Extreme Weather Watch: Guangzhou average temperature by month (NOAA 1991–2020)', u: 'https://www.extremeweatherwatch.com/cities/guangzhou/average-temperature-by-month' },
  ulClimate: { t: 'Weather Atlas: Ulanqab climate (averaging period not stated)', u: 'https://www.weather-atlas.com/en/china/ulanqab-climate' },
  odense:   { t: 'Ramboll: Meta surplus heat to district heating, Odense', u: 'https://www.ramboll.com/en-us/technology/projects/energy/meta-surplus-heat-to-district-heating' },
  odenseAL: { t: 'Alfa Laval: waste heat from Odense data center to warm local community', u: 'https://www.alfalaval.com/media/stories/industrial-heat-pumps/waste-heat-from-odense-data-center-to-warm-local-community/' }
};

/* constants used by the formulas */
const C = {
  pgCp: 3970,   // J/(kg·K), 25 % propylene glycol: midpoint of 0.960 (20 %) and 0.935 (30 %) Btu/(lb·°F)
  pgRho: 1.02,  // kg/L
  wCp: 4180,    // J/(kg·K), water
  oilRho: 0.81, // kg/L, single-phase immersion oil
  oilCp: 2000,  // J/(kg·K)
  tsat: 49,     // °C, two-phase fluid boiling point at 1 atm
  hfg: 88000,   // J/kg, latent heat at the boiling point
  chf: 15,      // W/cm², practical heat-flux limit of a planar copper boiling surface
  lpmkw: 1.5,   // L/min per kW, cold-plate flow guideline
  airRho: 1.2, airCp: 1005,
  dryApproach: 5, cduApproach: 3, // K, assumed
  otherLoss: 0.07,                // UPS, distribution, lighting as a fraction of IT power, assumed
  loopVolPerMW: 2                 // m³ of secondary-loop coolant per MW of IT, assumed
};

/* parameter table shown on the page ("参数与来源") */
const PARAMS = [
  { name: '25% 丙二醇水溶液：比热', v: '3970 J/(kg·K)', type: 'spec', src: ['etbPG'], note: '20% 与 30% 浓度数据（0.960 / 0.935 Btu/(lb·°F)）的中值；原表未写明温度' },
  { name: '25% 丙二醇水溶液：密度', v: '1.02 kg/L', type: 'spec', src: ['etbPG'], note: '比重，参考温度 60°F' },
  { name: '水：比热', v: '4180 J/(kg·K)', type: 'textbook' },
  { name: '空气：密度、比热', v: '1.2 kg/m³，1005 J/(kg·K)', type: 'textbook' },
  { name: '单相浸没油：密度', v: '0.81 kg/L', type: 'spec', src: ['lubrizol', 'fuchs'], note: '两家数据表 0.79–0.83 的中间值' },
  { name: '单相浸没油：比热', v: '2000 J/(kg·K)', type: 'spec', src: ['lubrizol', 'fuchs'], note: '两家数据表 1810–2165 的中间值' },
  { name: '两相氟化液：沸点', v: '49°C', type: 'spec', src: ['novec649'], note: '以 3M Novec 649 为例；3M 已于 2025 年底退出 PFAS 生产', src2: ['pfas'] },
  { name: '两相氟化液：汽化潜热', v: '88 kJ/kg', type: 'spec', src: ['novec649'] },
  { name: '冷板热阻 R(q) = 0.019 × q^−0.41', v: '0.031 / 0.016 / 0.012 K/W（0.3 / 1.5 / 3 L/min）', type: 'measured', src: ['storagereview'], note: '用一块 GB300 冷板的公开曲线拟合，只在 0.3–3 L/min 内有效；表示冷却液进口到冷板底面' },
  { name: '冷板推荐流量', v: '1.5 L/min 每 kW', type: 'spec', src: ['coolit'] },
  { name: '平面铜沸腾表面的实用热流上限', v: '约 15 W/cm²', type: 'measured', src: ['ocp2p'] },
  { name: 'ASHRAE 设施水温等级', v: 'W32 / W40 / W45（供水上限 °C）', type: 'spec', src: ['ashraeW'] },
  { name: '广州 7 月平均最高 / 最低气温', v: '33.3 / 26.0°C', type: 'measured', src: ['gzClimate'] },
  { name: '乌兰察布 7 月平均最高 / 最低气温', v: '25.4 / 13.6°C', type: 'measured', src: ['ulClimate'] },
  { name: '浸没芯片到液体的热阻', v: '0.03 + 0.08/√(q/20) K/W', type: 'assumed', note: '没有找到可比的公开数据，单相浸没的芯片温度只作示意' },
  { name: '沸腾换热系数', v: '1.0 W/(cm²·K)', type: 'assumed' },
  { name: '冷凝盘管换热能力 UA', v: '650 × √(q/30) W/K', type: 'assumed' },
  { name: '干冷器 / CDU 换热端差', v: '5 K / 3 K', type: 'assumed' },
  { name: 'UPS、配电、照明损耗', v: 'IT 功率的 7%', type: 'assumed' },
  { name: '液冷冷却电耗', v: '泵 2%，干冷器风机 1.5–3%，补冷冷机 COP 6', type: 'assumed', note: '设施水超过 W32 上限时冷机按比例补冷' },
  { name: '风冷冷却电耗', v: '空调风机 5%，泵 2%，冷却塔 1%，冷机 COP = 6.5 − 0.12(T − 20)', type: 'assumed', note: '室外低于 14°C 开始自然冷却，8°C 以下全部自然冷却' },
  { name: '二次侧回路水量', v: '每 MW IT 约 2 m³', type: 'assumed' },
  { name: '冷板液冷的热量捕获比例', v: '80%（可调）', type: 'assumed', note: '其余热量由空调带走' },
  { name: '余热热泵 COP（约 45°C 升到 70°C）', v: '4（可调）', type: 'assumed', note: '保守取值；Odense 案例把余热升到 70–75°C', src2: ['odense'] },
  { name: '供暖热指标', v: '45 W/m²（可调）', type: 'assumed', note: '请按当地建筑节能标准核对' },
  { name: '每户面积', v: '100 m²', type: 'assumed' },
  { name: '日温度和负荷曲线形状', v: '温度按余弦变化，15 时最高；训练负荷恒定 90%，推理负荷 60–85% 白天高', type: 'assumed' }
];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- equipment models ---------- */

/** Cold-plate resistance, coolant inlet to plate base, K/W. Fit to the published GB300 curve, valid 0.3–3 L/min. */
function rColdPlate(q) { return 0.019 * Math.pow(q, -0.41); }

/** Two GPUs, cold plates in series. v.p W per GPU, v.q L/min, v.t inlet °C. */
function coldPlate(v) {
  const m = v.q / 60 * C.pgRho, d = v.p / (m * C.pgCp), R = rColdPlate(v.q);
  return { m, d, R, tout: v.t + 2 * d, tb1: v.t + v.p * R, tb2: v.t + d + v.p * R,
    lpmkw: v.q / (2 * v.p / 1000), extrap: v.q < 0.3 || v.q > 3 };
}

/** Five servers in a single-phase tank. v.p kW per server, v.q L/min, v.t inlet °C. */
function singlePhase(v) {
  const tot = 5 * v.p * 1000, m = v.q / 60 * C.oilRho, d = tot / (m * C.oilCp);
  const Pc = 0.3 * v.p * 1000, R = 0.03 + 0.08 / Math.sqrt(v.q / 20); // assumed
  return { tot, m, d, tout: v.t + d, tj: v.t + d / 2 + Pc * R };
}

/** Ten chips boiling in a two-phase tank. v.p W per chip, v.a boiling area cm², v.t condenser water in °C, v.q water L/min. */
function twoPhase(v) {
  const tot = 10 * v.p * 1.25;                  // other server parts assumed +25 %
  const flux = v.p / v.a, film = flux > C.chf, superheat = flux / 1.0;
  const mw = v.q / 60, dTw = tot / (mw * C.wCp), UA = 650 * Math.sqrt(v.q / 30);
  const need = v.t + dTw / 2 + tot / UA, Tsat = Math.max(C.tsat, need);
  return { tot, flux, film, dTw, Tsat, cond: need > C.tsat + 0.05, vap: tot / C.hfg * 1000,
    tj: Tsat + (film ? superheat * 4 : superheat) };
}

/** Rack to CDU to dry cooler. v.p rack kW, v.q secondary L/min, v.t outdoor °C, v.w facility-water limit °C (ASHRAE class). */
function loop(v) {
  const m = v.q / 60 * C.pgRho, d = v.p * 1000 / (m * C.pgCp);
  const Tfree = v.t + C.dryApproach, free = Tfree <= v.w, Tp = clamp(Tfree, 18, v.w), Ts = Tp + C.cduApproach;
  const dTp = d * C.pgCp * C.pgRho / C.wCp;    // equal volume flow on the primary side
  return { m, d, free, Tp, Ts, Tr: Ts + d, Tpr: Tp + dTp, dTp, air: v.p * 1000 / (C.airRho * C.airCp * 12) * 3600 };
}

/* ---------- grid view ---------- */

const CITIES = {
  gz: { name: '广州 7 月', tmax: 33.3, tmin: 26.0, src: 'gzClimate' },
  ul: { name: '乌兰察布 7 月', tmax: 25.4, tmin: 13.6, src: 'ulClimate' }
};
function tempAt(c, h) { return (c.tmax + c.tmin) / 2 + (c.tmax - c.tmin) / 2 * Math.cos(2 * Math.PI * (h - 15) / 24); }
function itShare(type, h) {
  if (type === 'train') return 0.9;
  const x = (h - 7) / 16;
  return x >= 0 && x <= 1 ? 0.6 + 0.25 * Math.sin(Math.PI * x) : 0.6;
}
/** Cooling and other overhead as fractions of IT power. plant = the part that can be switched off for demand response (not pumps). */
function overhead(kind, T) {
  const other = C.otherLoss;
  if (kind === 'liquid') {
    const fan = 0.015 + 0.015 * clamp((T - 10) / 17, 0, 1), frac = clamp((T + C.dryApproach - 32) / 6, 0, 1), chill = frac / 6;
    return { cool: 0.02 + fan + chill, other, chill, plant: fan + chill };
  }
  const econ = clamp((14 - T) / 6, 0, 1), cop = clamp(6.5 - 0.12 * (T - 20), 3, 8), chill = (1 - econ) / cop;
  return { cool: 0.08 + chill, other, chill, plant: 0.01 + chill };
}
/** 24 h grid demand. o.cap MW of IT, o.city key, o.type 'train' | 'infer'. */
function loadCurve(o) {
  const c = CITIES[o.city], rows = [];
  for (let h = 0; h < 24; h++) {
    const T = tempAt(c, h), it = o.cap * itShare(o.type, h), L = overhead('liquid', T), A = overhead('air', T);
    rows.push({ h, T, it, liq: it * (1 + L.cool + L.other), air: it * (1 + A.cool + A.other),
      pueL: 1 + L.cool + L.other, pueA: 1 + A.cool + A.other, plantL: it * L.plant });
  }
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const peak = k => rows.reduce((b, r) => (r[k] > b[k] ? r : b));
  const pkL = peak('liq'), pkA = peak('air');
  return { rows, itMWh: sum('it'), liqMWh: sum('liq'), airMWh: sum('air'),
    pueL: sum('liq') / sum('it'), pueA: sum('air') / sum('it'), pkL, pkA,
    lfL: sum('liq') / 24 / pkL.liq, lfA: sum('air') / 24 / pkA.air };
}
/** Cooling plant switched off while pumps keep running: IT heat goes into the coolant.
    o.it MW of heat, o.plant MW shed, o.vLoop m³ glycol, o.vTank m³ water, o.dT allowed rise K, o.target min. */
function demandResponse(o) {
  const capLoop = o.vLoop * 1000 * C.pgRho * C.pgCp * o.dT, capTank = o.vTank * 1000 * C.wCp * o.dT, heat = o.it * 1e6;
  const sLoop = capLoop / heat, sAll = (capLoop + capTank) / heat;
  const need = Math.max(0, (o.target * 60 * heat - capLoop) / (1000 * C.wCp * o.dT));
  return { minLoop: sLoop / 60, minAll: sAll / 60, secLoop: sLoop, shedMW: o.plant, shedMWh: o.plant * sAll / 3600, tankNeed: need };
}
/** o.it MW, o.cap 0–1 captured by liquid, o.cop heat-pump COP, o.hi W/m², o.home m², o.hours heating hours per year. */
function heatRecovery(o) {
  const q = o.it * o.cap, out = q * o.cop / (o.cop - 1), el = out / o.cop, area = out * 1e6 / o.hi;
  return { q, out, el, area, homes: area / o.home, gwh: out * o.hours / 1000 };
}

/* ---------- checks against published numbers ---------- */
function validation() {
  const dt = (P, lpm, cp, rho) => P / (lpm / 60 * rho * cp);
  const rows = [];
  [[0.3, 0.031], [1.5, 0.017], [3, 0.012]].forEach(([q, r]) =>
    rows.push({ k: `冷板热阻，${q} L/min`, model: rColdPlate(q), ref: r, unit: 'K/W', dig: 3, src: 'storagereview' }));
  rows.push({ k: 'GB200 NVL72：120 kW、180 L/min 时的温升', model: dt(120000, 180, C.pgCp, C.pgRho), ref: 10, unit: 'K', dig: 1, src: 'alliance',
    note: '与厂商给出的设计温升一致' });
  rows.push({ k: 'GB200 NVL72：120 kW、2 L/s 时的温升', model: dt(120000, 120, C.wCp, 1), ref: 20, unit: 'K', dig: 1, src: 'reg',
    note: '公开说法的约 20°C 与能量守恒不符：按 2 L/s 算，20°C 温升对应约 167 kW，可能是口头近似' });
  rows.push({ k: 'Odense：45 MW 余热供暖可供多少户', model: 45e6 / 45 / 100, ref: '7,000–11,000', unit: '户', dig: 0, src: 'odenseAL',
    note: '公开数字本身就不一致（Alfa Laval 约 7,000 户，Meta 约 11,000 户）；模型落在区间内' });
  return rows;
}

root.LC = { SOURCES, PARAMS, C, CITIES, clamp, rColdPlate, coldPlate, singlePhase, twoPhase, loop,
  tempAt, itShare, overhead, loadCurve, demandResponse, heatRecovery, validation };
})(typeof window !== 'undefined' ? window : globalThis);
