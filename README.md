# Data-Centre Liquid Cooling in 3D, and What It Means for the Grid

[中文说明](README.zh-CN.md) · **Live page: https://zhujiayi233.github.io/liquid-cooling-3d/**

An interactive three.js page that shows how four liquid-cooling designs move heat away from chips: cold plates,
single-phase immersion, two-phase immersion, and the full rack-to-outdoor loop. Behind the animation is a small
engineering model, and a grid-side analysis built on it. It answers three questions for a 10 MW liquid-cooled AI data
centre: what load the grid sees over a day, whether the cooling plant can take part in demand response, and how many
homes the waste heat could heat.

Every parameter is either cited or marked as an assumption. Where the result depends on an assumption, the
assumption is a slider on the page.

![Cold-plate scene: coolant turns from blue to red as it passes two GPU cold plates in series](figures/cold-plate.jpg)

**Main results** (10 MW of IT, AI-training load, average July day; simplified model, parameters below):

| | Guangzhou, July | Ulanqab, July |
|---|---|---|
| Peak grid demand, liquid / air | 11.6 / 12.2 MW (**−5 %**) | 10.1 / 11.9 MW (**−15 %**) |
| Average PUE, liquid / air | 1.20 / 1.34 | 1.11 / 1.30 |
| Daily energy, liquid / air | 259 / 289 MWh | 240 / 281 MWh |
| Swing in liquid-cooled load over the day | **1.5 MW** (air: 0.3 MW) | 0.1 MW (air: 0.4 MW) |
| Cooling power that can be switched off at peak, liquid / air | 1.77 / 1.92 MW | 0.26 / 1.63 MW |

1. **Liquid cooling saves the most where it is cool.** In Ulanqab the dry coolers keep facility water below the
   32 °C limit of ASHRAE class W32 all day, so no chiller runs and PUE is 1.11. In Guangzhou the 33 °C afternoon
   pushes facility water above 32 °C, a trim chiller starts, and hourly PUE peaks at 1.29.
2. **In a hot climate a liquid-cooled site is more weather-sensitive than an air-cooled one.** Its load swings by
   1.5 MW over the day against 0.3 MW for air cooling, because the air-cooled chiller runs around the clock anyway.
   Liquid cooling still saves 30 MWh a day in Guangzhou, but mostly at night: the afternoon peak is only 5 % lower.
   Grid capacity planning should not assume that peak demand falls in proportion to energy savings.
3. **The coolant's own thermal inertia is tiny.** A 20 m³ secondary loop allowed to warm by 7 K (25 → 32 °C)
   absorbs 9 MW of IT heat for only **63 seconds**. Riding through a 30-minute demand-response event needs a
   chilled-water tank of about **530 m³**, or curtailing compute instead. In a cool climate there is also little to
   shed: 0.26 MW in Ulanqab, because the plant is already running on fans alone.
4. **Waste heat:** 9 MW of average IT load with 80 % captured gives 7.2 MW at about 45 °C. A heat pump with COP 4
   lifts it to 9.6 MW at about 70 °C, enough for about 213,000 m² of housing (about 2,100 homes at 45 W/m² and
   100 m² per home), or 27,600 MWh per heating season. The heat pump adds 2.4 MW of electrical load in winter.
5. **Validation.** The cold-plate fit is within 6 % of all three published measurements. For a GB200 NVL72 rack
   (120 kW) at 180 L/min, the model gives a 9.9 K rise against the vendor's 10 K design figure. The widely quoted
   "25 °C in, 2 L/s, about 20 °C warmer" for the same rack does not close an energy balance: 2 L/s and 120 kW give
   14.4 K, and a 20 K rise at 2 L/s would mean about 167 kW. It is probably a spoken approximation. Scaled to
   Odense, the heat-recovery ratios give 10,000 homes for 45 MW; the published figures are 7,000 to 11,000.

![24-hour grid demand in Guangzhou in July: liquid cooling rises in the afternoon when the trim chiller starts](figures/load-curve-guangzhou.jpg)

## The four 3D scenes

| Scene | What it shows |
|---|---|
| Cold plate | Two GPUs with copper cold plates in series. Coolant follows the serpentine micro-channels. The second GPU runs hotter because it receives coolant already warmed by the first. |
| Single-phase immersion | Five servers standing in dielectric oil. Oil warms around the heat sinks, rises, leaves at the top, is cooled in a heat exchanger and returns at the bottom. |
| Two-phase immersion | Bubbles form on the chips, vapour rises to a condenser coil, and droplets fall back. Shrinking the boiling area past the critical heat flux shows film boiling. Hot condenser water raises the boiling point. |
| Full loop | Rack, CDU plate heat exchanger, dry cooler. The secondary (indoor) and primary (outdoor) loops are shown separately, with the ASHRAE W32 / W40 / W45 facility-water classes. |

![Two-phase immersion scene](figures/two-phase.jpg)

## Model

| Part | Formula |
|---|---|
| Coolant temperature rise | ΔT = P / (ṁ·cp) |
| Cold-plate resistance (coolant inlet to plate base) | R(q) = 0.019 · q^−0.41 K/W, q in L/min, fitted to a published GB300 cold-plate curve, valid 0.3–3 L/min |
| Two-phase boiling | vapour rate = P / h_fg; surface heat flux = P / A, film boiling above about 15 W/cm²; the boiling point rises when the condenser cannot keep up |
| Full loop | facility water = outdoor + 5 K (dry cooler), secondary supply = facility water + 3 K (CDU); a chiller is needed when facility water would exceed the W-class limit |
| Cooling power | liquid: pumps 2 %, dry-cooler fans 1.5–3 %, trim chiller COP 6; air: CRAH fans 5 %, pumps 2 %, tower 1 %, chiller COP 6.5 − 0.12(T − 20); plus 7 % for UPS, distribution and lighting |
| Demand response | ride-through time t = ρ·V·cp·ΔT / P_IT, with the cooling plant off and pumps running |
| Heat recovery | heat out = recovered heat · COP / (COP − 1); heated area = heat out / heat index |

All formulas are in [`js/physics.js`](js/physics.js), as pure functions with no DOM or three.js dependency.
[`tests/index.html`](tests/index.html) runs 31 checks on them (energy balance, the published data points, limiting
cases) in any browser.

## Parameters and sources

| Parameter | Value | Type | Source |
|---|---|---|---|
| 25 % propylene glycol, cp / density | 3970 J/(kg·K), 1.02 kg/L | datasheet | [Engineering ToolBox](https://engineeringtoolbox.com/propylene-glycol-d_363.html) |
| Immersion oil, density / cp | 0.81 kg/L, 2000 J/(kg·K) | datasheet | [Lubrizol](https://lubrizol.com/Thermal-Management/Immersion-Cooling/Compuzol-Immersion-Fluid-Solution), [FUCHS](https://www.fuchs.com/us/en/single-phase-immersion-cooling-fluids/) |
| Two-phase fluid boiling point / latent heat | 49 °C, 88 kJ/kg | datasheet | [3M Novec 649](https://multimedia.3m.com/mws/media/569865O/3m-novec-engineered-fluid-649.pdf) |
| Cold-plate resistance curve | 0.031 / 0.017 / 0.012 K/W at 0.3 / 1.5 / 3 L/min | measured | [StorageReview](https://www.storagereview.com/review/msi-xpertstation-ws300-thermals-why-a-1300w-gb300-does-not-throttle-on-a-desk) |
| Cold-plate flow guideline | 1.5 L/min per kW | vendor guideline | [CoolIT](https://www.coolitsystems.com/wp-content/uploads/2025/03/4000W-coldplate-Technical-Brief-f-1.pdf) |
| Practical heat-flux limit, planar copper | about 15 W/cm² | published | [OCP paper 9128](https://www.opencompute.org/documents/9128-global26-paper/) |
| Facility-water classes | W32 / W40 / W45 | standard (secondary summary) | [Upsite on ASHRAE TC 9.9](https://www.upsite.com/blog/major-changes-to-ashraes-fifth-edition-of-thermal-guidelines-part-3-liquid-cooling-chapter-updates/) |
| GB200 NVL72 rack power | about 120 kW | vendor | [NVIDIA](https://docs.nvidia.com/dgx/dgxgb200-user-guide/hardware.html) |
| July mean max / min | Guangzhou 33.3 / 26.0 °C, Ulanqab 25.4 / 13.6 °C | climate data | [Extreme Weather Watch (NOAA 1991–2020)](https://www.extremeweatherwatch.com/cities/guangzhou/average-temperature-by-month), [Weather Atlas](https://www.weather-atlas.com/en/china/ulanqab-climate) |
| PUE references | global average 1.56; China: ≤ 1.25 new large sites, ≤ 1.2 national hub sites | survey, policy | [Uptime 2024](https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/2024.GlobalDataCenterSurvey.Report.pdf), [NDRC 2024 action plan](https://www.gov.cn/zhengce/zhengceku/202407/P020240724272072479001.pdf) |
| Cooling-power fractions, approach temperatures, loop volume (2 m³/MW), heat-capture share (80 %), heat-pump COP (4), heat index (45 W/m²), daily temperature and load shapes, immersion chip resistance, boiling coefficient, condenser UA | see page | **assumed** | none found; the results that depend on them have sliders |

The page has the full table and reference list.

## Limitations

- The model uses lumped parameters. There is no CFD, no flow maldistribution between servers and no transient
  heating of the metal.
- The cold-plate curve comes from one product. The chip junction temperature is not shown, because the
  junction-to-case resistance is not published.
- Cooling-power fractions are engineering estimates, not measurements from a specific site. Absolute PUE values
  should be read as indicative; the comparisons between cities and between liquid and air are more robust than
  the absolute values.
- The demand-response estimate assumes all IT heat goes into the coolant while the plant is off. It ignores the
  rebound when the plant restarts.
- One average July day per city, not a full year of hourly weather.

## Run it

It is a static page. Serve the folder with any static server, for example:

```
python -m http.server 8765
```

Then open `http://localhost:8765/` for the page and `http://localhost:8765/tests/` for the tests. three.js r128 is
loaded from jsDelivr.

```
index.html        page layout and styles
js/physics.js     all formulas and parameters (with sources)
js/scene.js       the four three.js scenes
js/app.js         controls, grid analysis, chart, validation and source tables
tests/index.html  browser-run checks of physics.js
figures/          screenshots used in this README
```
