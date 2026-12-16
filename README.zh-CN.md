# 数据中心液冷 3D 演示与电网视角分析

[English](README.md) · **在线访问：https://zhujiayi233.github.io/liquid-cooling-3d/**

一个基于 three.js 的交互网页，演示四种液冷方式怎样把芯片的热量带走：冷板式、单相浸没、两相浸没，以及从机柜到室外的整体冷却回路。动画背后是一个简化工程模型，在此基础上又做了电网视角的分析。分析针对一座 10 MW 的液冷 AI 数据中心，回答三个问题：电网每天看到的是怎样的负荷，冷却系统能不能参与需求响应，余热能供暖多少户。

所有参数要么注明出处，要么标为假设；结果对假设敏感的地方，都在页面上做成了可调滑块。

![冷板场景：冷却液流过两块串联的 GPU 冷板，由蓝变红](figures/cold-plate.jpg)

**主要结论**（IT 容量 10 MW，AI 训练负荷，7 月平均日；简化模型，参数见下文）：

| | 广州 7 月 | 乌兰察布 7 月 |
|---|---|---|
| 电网峰值负荷，液冷 / 风冷 | 11.6 / 12.2 MW（**−5%**） | 10.1 / 11.9 MW（**−15%**） |
| 平均 PUE，液冷 / 风冷 | 1.20 / 1.34 | 1.11 / 1.30 |
| 日用电量，液冷 / 风冷 | 259 / 289 MWh | 240 / 281 MWh |
| 液冷负荷的日内波动 | **1.5 MW**（风冷 0.3 MW） | 0.1 MW（风冷 0.4 MW） |
| 峰时可关停的冷却设备功率，液冷 / 风冷 | 1.77 / 1.92 MW | 0.26 / 1.63 MW |

1. **液冷在凉爽地区省得最多。** 乌兰察布全天靠干冷器就能把设施水控制在 ASHRAE W32 的 32°C 上限以下，不开冷机，PUE 为 1.11。广州午后气温 33°C，设施水超过 32°C，需要冷机补冷，逐时 PUE 最高到 1.29。
2. **在炎热地区，液冷数据中心的负荷反而对天气更敏感。** 液冷负荷日内波动 1.5 MW，风冷只有 0.3 MW，因为风冷的冷机本来就全天运行。广州液冷每天仍省 30 MWh，但主要省在夜间，午后高峰只低 5%。做电网容量规划时，不能按节能比例去估算峰值负荷的下降。
3. **冷却液本身的热惯性很小。** 20 m³ 的二次侧回路允许升温 7 K（25 → 32°C），只能吸收 9 MW IT 发热 **63 秒**。要撑过 30 分钟的需求响应，需要约 **530 m³** 的蓄冷水罐，或者直接降低算力。在凉爽地区可削减的也很少：乌兰察布峰时只有 0.26 MW，因为冷却系统本来就只开风机。
4. **余热回收：** IT 平均负荷 9 MW，液冷捕获 80%，得到约 45°C 的余热 7.2 MW。用 COP 为 4 的热泵升到约 70°C，可供热 9.6 MW，约能供暖 21.3 万 m²（按 45 W/m²、每户 100 m² 计，约 2,100 户），一个供暖季约 27,600 MWh。热泵会在冬季新增 2.4 MW 的用电负荷。
5. **模型校核。** 冷板热阻拟合与三个公开实测点的误差都在 6% 以内。GB200 NVL72 机柜（120 kW）在 180 L/min 下，模型算出温升 9.9 K，厂商给出的设计温升为 10 K。同一机柜流传很广的说法是“25°C 进水、2 L/s、出水高约 20°C”，这个说法能量不守恒：按 120 kW、2 L/s 算温升只有 14.4 K，2 L/s 下温升 20 K 相当于约 167 kW，很可能是口头近似。用同样的余热比例换算 Odense，45 MW 可供约 10,000 户，公开数字为 7,000 到 11,000 户。

![广州 7 月 24 小时电网负荷：午后冷机启动，液冷负荷上升](figures/load-curve-guangzhou.jpg)

## 四个 3D 场景

| 场景 | 演示内容 |
|---|---|
| 冷板式 | 两颗 GPU，铜冷板串联，冷却液沿蛇形微通道流动。第二颗 GPU 吃到的是被第一颗加热过的液体，所以更热。 |
| 单相浸没 | 五台服务器竖着泡在绝缘油里。油在散热鳍片周围被加热、上升，从槽顶流出，经换热器降温后从槽底送回。 |
| 两相浸没 | 芯片表面沸腾冒泡，蒸气上升到冷凝盘管，液滴落回液池。把沸腾面积调小到超过临界热流，会出现膜态沸腾；冷凝水太热，沸点会被抬高。 |
| 整体回路 | 机柜、CDU 板式换热器、干冷器。分别显示机房内的二次侧和室外的一次侧回路，可切换 ASHRAE W32 / W40 / W45 设施水等级。 |

![两相浸没场景](figures/two-phase.jpg)

## 模型

| 部分 | 公式 |
|---|---|
| 冷却液温升 | ΔT = P / (ṁ·cp) |
| 冷板热阻（冷却液进口到冷板底面） | R(q) = 0.019 · q^−0.41 K/W，q 单位 L/min，按一块 GB300 冷板的公开曲线拟合，适用 0.3–3 L/min |
| 两相沸腾 | 蒸发量 = P / h_fg；表面热流 = P / A，超过约 15 W/cm² 出现膜态沸腾；冷凝能力不足时沸点升高 |
| 整体回路 | 设施水 = 室外温度 + 5 K（干冷器）；二次侧供液 = 设施水 + 3 K（CDU）；设施水超过 W 等级上限时需要冷机 |
| 冷却电耗 | 液冷：泵 2%，干冷器风机 1.5–3%，补冷冷机 COP 6；风冷：空调风机 5%，泵 2%，冷却塔 1%，冷机 COP = 6.5 − 0.12(T − 20)；另加 7% 的 UPS、配电和照明损耗 |
| 需求响应 | 冷却设备关停、泵继续运行时，可持续时间 t = ρ·V·cp·ΔT / P_IT |
| 余热回收 | 供热量 = 回收热量 · COP / (COP − 1)；供暖面积 = 供热量 / 热指标 |

所有公式都在 [`js/physics.js`](js/physics.js) 里，是不依赖页面和 three.js 的纯函数。[`tests/index.html`](tests/index.html) 在浏览器里对它们做 31 项检查，包括能量守恒、公开数据点和极限工况。

## 参数与来源

| 参数 | 取值 | 类型 | 来源 |
|---|---|---|---|
| 25% 丙二醇水溶液：比热 / 密度 | 3970 J/(kg·K)，1.02 kg/L | 数据表 | [Engineering ToolBox](https://engineeringtoolbox.com/propylene-glycol-d_363.html) |
| 浸没油：密度 / 比热 | 0.81 kg/L，2000 J/(kg·K) | 数据表 | [Lubrizol](https://lubrizol.com/Thermal-Management/Immersion-Cooling/Compuzol-Immersion-Fluid-Solution)、[FUCHS](https://www.fuchs.com/us/en/single-phase-immersion-cooling-fluids/) |
| 两相氟化液：沸点 / 汽化潜热 | 49°C，88 kJ/kg | 数据表 | [3M Novec 649](https://multimedia.3m.com/mws/media/569865O/3m-novec-engineered-fluid-649.pdf) |
| 冷板热阻曲线 | 0.3 / 1.5 / 3 L/min 时 0.031 / 0.017 / 0.012 K/W | 实测 | [StorageReview](https://www.storagereview.com/review/msi-xpertstation-ws300-thermals-why-a-1300w-gb300-does-not-throttle-on-a-desk) |
| 冷板推荐流量 | 每 kW 1.5 L/min | 厂商建议 | [CoolIT](https://www.coolitsystems.com/wp-content/uploads/2025/03/4000W-coldplate-Technical-Brief-f-1.pdf) |
| 平面铜沸腾表面实用热流上限 | 约 15 W/cm² | 论文 | [OCP 9128](https://www.opencompute.org/documents/9128-global26-paper/) |
| 设施水温等级 | W32 / W40 / W45 | 标准（二手转述） | [Upsite 对 ASHRAE TC 9.9 的解读](https://www.upsite.com/blog/major-changes-to-ashraes-fifth-edition-of-thermal-guidelines-part-3-liquid-cooling-chapter-updates/) |
| GB200 NVL72 机柜功率 | 约 120 kW | 厂商 | [NVIDIA](https://docs.nvidia.com/dgx/dgxgb200-user-guide/hardware.html) |
| 7 月平均最高 / 最低气温 | 广州 33.3 / 26.0°C，乌兰察布 25.4 / 13.6°C | 气候数据 | [Extreme Weather Watch（NOAA 1991–2020）](https://www.extremeweatherwatch.com/cities/guangzhou/average-temperature-by-month)、[Weather Atlas](https://www.weather-atlas.com/en/china/ulanqab-climate) |
| PUE 参照 | 全球平均 1.56；中国新建大型数据中心 ≤ 1.25，国家枢纽节点 ≤ 1.2 | 调查、政策 | [Uptime 2024](https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/2024.GlobalDataCenterSurvey.Report.pdf)、[发改委 2024 年专项行动计划](https://www.gov.cn/zhengce/zhengceku/202407/P020240724272072479001.pdf) |
| 冷却电耗比例、换热端差、回路水量（2 m³/MW）、热量捕获比例（80%）、热泵 COP（4）、供暖热指标（45 W/m²）、日温度和负荷曲线形状、浸没芯片热阻、沸腾换热系数、冷凝盘管 UA | 见页面 | **假设** | 没有找到可直接引用的数据；依赖这些假设的结果都有滑块 |

完整的参数表和参考资料列表见页面。

## 局限

- 集总参数模型，没有 CFD，不考虑服务器之间的流量分配不均，也不考虑金属的瞬态升温。
- 冷板曲线只来自一款产品。页面不显示芯片结温，因为结壳热阻没有公开。
- 冷却电耗比例是工程估计，不是某个具体数据中心的实测。PUE 的绝对值只作参考；城市之间、液冷与风冷之间的对比，比绝对值更可靠。
- 需求响应按冷却设备关停期间 IT 发热全部进入冷却液估算，没有考虑恢复运行时的反弹负荷。
- 每个城市只算了 7 月平均日，没有用全年逐时气象数据。

## 运行

这是一个静态网页，用任意静态服务器打开所在文件夹即可，例如：

```
python -m http.server 8765
```

然后打开 `http://localhost:8765/` 查看页面，`http://localhost:8765/tests/` 运行测试。three.js r128 从 jsDelivr 加载。

```
index.html        页面结构和样式
js/physics.js     全部公式和参数（含来源）
js/scene.js       四个 three.js 场景
js/app.js         交互控件、电网分析、图表、校核表和来源表
tests/index.html  在浏览器里运行的 physics.js 检查
figures/          README 用到的截图
```
