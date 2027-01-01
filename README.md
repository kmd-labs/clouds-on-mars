# Clouds on Mars

An interactive 3D globe of Martian water-ice clouds, dust and polar ice from MRO (MARCI, MCS), Hope (EXI),
MAVEN (IUVS), and samples of at most one month from Mars Global Surveyor (TES, MOC), Mars Express (VMC) and ExoMars TGO (ACS vertical profiles). It shows each day on a dual Mars / Earth timeline, can fill orbit gaps with four documented
methods (filled cells are marked), and shows the active rovers.

An independent project by KMD Labs, inspired by
[Cloudspotting on Mars](https://www.zooniverse.org/projects/matteocrismani/cloudspotting-on-mars-shapes).
Not an official product of NASA, the Emirates Mars Mission or the Cloudspotting on Mars team.

Live: https://kmd-labs.github.io/clouds-on-mars/ · Built with the KMD design system (Angular 21 + Three.js,
static on GitHub Pages).

## Run

```bash
git submodule update --init --recursive   # src/design-system is a submodule; nothing compiles without it
npm ci
npm start                                 # http://localhost:4200
npm run build:gh-pages                    # production build with --base-href /clouds-on-mars/
```

## What the app shows

| Control | Options |
|---|---|
| **Dataset** (top right) | Mix UV (Hope EXI + MAVEN IUVS) · Merged Hope EXI + MRO MCS · Hope EXI (from 6 Nov 2025) · MRO MCS (1 Nov – 19 Dec 2025) · MAVEN IUVS (last two months of the mission, 1 Oct – 5 Dec 2025, no data 5–6 Nov) · MAVEN UV colour (false-colour pictures of the same IUVS scans, no numeric scale) · MRO MARCI MY36 archive · MGS TES, January 2001 (MY25, Ls 97–111; water-ice absorption optical depth at 12.1 µm and dust at 9.3 µm) · MGS MOC, January 2001 (daily colour maps, pictures) · Mars Express VMC (photos of 19 days, pictures) · TGO ACS profiles (9 single places, 24 Nov – 5 Dec 2025; no map). The same panel holds **Compare** (split screen with another dataset or another date; MOC can be set beside TES on the same day, and the 2001 sets only beside each other) and the **Data sources** catalogue of every source checked (in app, available, archive, no cloud data). One line per dataset: an instrument-type icon, name and period; the description is behind the "i" (hover, keyboard focus or tap) |
| **Analysis** (top right) | Atmospheric layer, then day by day or seasonal baseline, then gap filling |
| **Visual** (top right) | **View**: Globe · 2D map (whole planet, equirectangular; graticule in °E, framed with a degree ruler; landmarks, scale bar for the latitude in view, rovers and landers, pan/zoom) · Cloud heights. Double-click or double-tap on the globe or map returns to the default view. **Show**, **Colours**, **Cloud scale** (UV cloud index only), **Cloud shape occurrence**, **Planet**, **Playback speed** and the glossary. Keys: G globe, M 2D map, H cloud heights, 0 default framing |
| **Look** | Navy panels with a lit top edge. Ice blue-white marks structure, selection and focus; the accent orange only the present moment and live things (timeline cursor and progress, play, active rovers, the brand). Tokens and design-system overrides: `src/styles/_hud.scss`. Explanations sit behind "i" buttons; reasons why a control is disabled stay visible |
| **Cloud heights** | Latitude × height sections of ice, dust and temperature from MCS profiles (`fetch:mcs-profiles`) |
| **Wind** | **Show > Wind (model)** (off at start, hash `wnd=sfc\|cld`): animated streaks near the ground or about 25 km up, from the OpenMARS reanalysis at the same season of Mars Year 33, not measured on the shown day; only for the 2025 datasets |
| **Shot by shot** | A third choice of **Analysis** beside Day by day and Seasonal baseline, for MAVEN IUVS and IUVS colour (their default) and Hope EXI (10 days only, not the default): one frame per scan or image, so clouds, day-night line and time belong to one moment (a MAVEN scan takes about an hour). Gap modes, the occurrence map and estimates are off; EXI has no shape outlines there. The timeline runs by real time, the double arrows jump a day. Link: `t=2025-10-02T06:19`; `m=shot` / `m=day` where it differs from the dataset's default, so a link with a date alone opens a MAVEN dataset on a single scan. Data: `datasets/*-shots/`, `imagery/iuvs-color-shots/`, listed as `shots` in the dataset's index entry. |
| **Follow photo** | A switch in the dock next to Animation (on by default, kept in `localStorage` `mars-clouds.follow`, not in links), shown only where there is a picture to go to: a photo of the Mars Express VMC dataset (globe: turn and distance; 2D map: pan and zoom), a single scan or image and an ACS profile (globe, turn only). A drag pauses it until the next step or play; a zoom keeps your distance. Off: steps and playback never move the camera. |
| **Starting state** | Mix UV (EXI + IUVS), 5 December 2025, globe, day by day, H₂O ice, gap mode E, Ice colours, cloud scale 0.5, Contrast planet, 0.5×, paused (`DEFAULT_START`; playback only starts when the user presses play, and the play button is highlighted once). Phones have the three panels in the dock's settings sheet. Links to the former regional views open the 2D map framed on that area |
| **Playback** | Each day stands still for 40% of its time and eases into the next during the rest; the date is the nearest day. The **Animation** switch under the playback buttons turns this off (remembered in the browser). Pausing shows exactly the selected day. In Raw gap mode the two days before also show, fainter, while playing. With reduced motion, days are not blended |
| **Layer** | H₂O ice clouds · CO₂ ice (cloud-forming conditions) · Dust (dust needs MCS or TES, CO₂ needs MCS) |
| **Gaps** | Raw · **A** last N days (3/5/7, older = fainter) · **C** interpolation (push-pull) · **D** typical season (MY34–36 average, stippled) · **E** (default) statistical model (seasonal average scaled per latitude by today's observations, stippled). D and E are for water ice only. |
| **Analysis mode** | Day by day, or **Seasonal baseline**: the dataset's own average per 5° Ls bin, over a **10-day** window (the bin, about 10 sols) or a **30-day** window (default; every observation within ±15 days of the bin's centre date, smoothed lightly in space with a Gaussian of about 1 cell = 0.5°, holes of up to 2 cells filled, nothing grown into unobserved areas). Built by `scripts/lib/grid.mjs` (`baseline-NN` and `baseline30-NN` files per dataset, listed in `meta.json`); hash `m=base`, `bw=10` (30 is the default and is omitted) |
| **Colours** | Natural · Ice (one hue, default) · Viridis · Cividis (colour-vision safe) · Bands (9 classes + contours); near-zero values stay see-through. For the UV cloud index (water ice of Mix UV, Mix, EXI, IUVS) **Cloud scale** sets the value drawn with the strongest colour: 0.3, 0.5 (default) or 0.8; hash `cs` (0.5 is omitted, and a link without it opens with 0.5). The data do not change; the other layers keep their own ranges |
| **Cloud shapes** | **Show > Cloud shapes** (off at start, hash `sh=1`) outlines the shapes detected on the shown day on the globe and 2D map: solid ellipse for a disk (cap) cloud, dashed for a gravity-wave field, dotted for a twilight cloud (see below), with a one-line count above the dock. UV colour uses the IUVS detections; not available for MCS, the dust and CO₂ layers, the seasonal baseline or cloud heights. In a split screen each half shows its own dataset's detections |
| **Twilight clouds** | Part of **Cloud shapes**, for the MAVEN datasets (IUVS, IUVS colour, Mix UV; also that half of a split screen): 6 clouds on 1–3 December 2025, before sunrise, as soft pictures with a dotted outline labelled with the minimum height (a lower limit from sunlight geometry). On other MAVEN days a link leads to the closest of those days. A list searched over 1 October – 5 December 2025 and checked by eye by AI: not complete, not checked by a scientist, no frequency; a day without one does not mean there were none. UV cannot tell water ice from dust or CO₂ ice. Drawn where the line of sight meets the surface. Not part of the occurrence maps. Built offline by `node scripts/build-twilight.mjs` from the cached IUVS swaths into `src/assets/data/twilight/` (method, limits and the one excluded candidate in its header). Nothing is downloaded until Cloud shapes is on |
| **Day and night** | **Show > Day and night** (on at start, hash `tn=1`; a link without it opens with it off) draws the day-night boundary on the globe, the 2D map and the mini-map for the moment of the picture: a VMC photo's exposure in its own dataset (or beside a daily map without exact times), the shown profile's time in the ACS dataset, otherwise the middle of an IUVS orbit's scan or the time of an EXI image (the readout above the dock names it and steps through a day's moments). Geometry from the time (NASA GISS Mars24), not brightness from the picture. Not offered for MARCI, MCS, TES and MOC daily maps (no single moment), cloud heights, the seasonal baseline or the occurrence map; in a split screen it covers the left side |
| **VMC photos** | **Show > VMC photos** (off at start, hash `ph=1`, `ph=2` for a day's second picture) shows the day's Mars Express VMC picture in the IMAGE window and marks its place on the globe and 2D map with a thin outline; the picture itself is laid on the planet only when **Mars Express VMC** is the chosen dataset. The window holds the camera's own view, the time, the nearest EXI image, the placement error, credit and source file, and previous / next photo; days with photos are marked on the timeline. Days without one offer the nearest; a dataset without photo dates offers Mix UV on 13 November 2025. Not shown with cloud heights, the seasonal baseline or the shape occurrence map. In a split screen it covers both datasets, but only the left half of a pinned-date comparison. Visible light, one moment: not the same as the day's ultraviolet map. Nothing under `vmc/` is downloaded until switched on. With the **Mars Express VMC** dataset chosen, the map shows its daily picture and the window shows the camera's own view |
| **ACS profiles** | **Show > ACS profiles** (off at start, hash `ac=1`) marks the ExoMars TGO ACS-MIR profiles of the dataset's days as rings on the globe and 2D map (the shown day's bright, with the highest level with ice; others faint, click to go there) and adds rings under the timeline. The **PROFILE** window has the source's observation id, date, local time, place and a chart of aerosol extinction at 3.2 µm (dust and ice) against km above the surface, with uncertainties and the levels with detected ice. IMAGE and PROFILE share one column; where both do not fit, the one opened last is open. The **TGO ACS · profiles** dataset (`d=acs-2025`) shows the points on a bare planet. Few points, often polar |
| **VMC placement** | 21 pictures on 19 days, 6 Nov – 5 Dec 2025. The labels give no pointing or roll, so KMD Labs solves them from the limb and surface markings (median error 10–30 km for 20 pictures, 67 km for 26 Nov; more near the edge; for the surface, so high clouds can appear shifted by tens of km). Mapped up to 65° emission, 77° for 13 Nov (the Elysium Mons cloud), with a mild limb-haze correction. Built offline by `node scripts/fetch-vmc.mjs` into `src/assets/data/vmc/` |
| **Cloud shape occurrence** | Off · Disk clouds · Gravity waves (hash `oc=disk\|wave`), then **This season** (30° Ls bin of the selected day) or **Whole year** (hash `op=year`). Replaces the cloud layer with the share of analysable MARCI days 2017–2022 (about 15:00 local time) with the shape detected, on a fixed scale: disks 0–60% per season, 0–30% whole year; waves 0–25% and 0–10%. Cells with fewer than 10 analysable days are shown as no data |
| **Shape detection** | Automatic, by KMD Labs, with the shape definitions of Cloudspotting on Mars: Shapes (not the volunteers' labels). Built offline by `node scripts/build-shapes.mjs` from the cached fetches into `src/assets/data/shapes/` (format and method in its header). Gravity waves only in MARCI, 30–62° latitude. Shapes are missed, so shares are lower bounds. Streak clouds were tried and rejected for low precision; dotted and vortex clouds are not attempted. Blind test by two AI judges: 65 of 66 disks and 23 of 26 wave detections accepted (probably somewhat optimistic; not checked by a scientist) |
| **Planet** | Red · Contrast · Topography (MOLA elevation re-tinted: slate lowlands, sand highlands, pale summits) · Briefing blue (dark navy relief with MOLA contour lines every 1 km, stronger every 5 km, 500 m as you zoom in; the Ice and dust scales run dark to bright) · Briefing Mars (dark oxide-red relief with faint contour lines every 5 km, 1 km as you zoom in; the same dark-to-bright scales, in cool blues for ice and sand colours for dust) · Nothing |
| **Polar caps** | Off at start (switch in Visual > Show). Always option **B**: a steady seasonal cap (MY34–36, interpolated by Ls, ±5-day smoothing, polar night = CO₂ frost) whose **edges** follow recent observations; the edge is outlined and tinted blue where it advanced, amber where it retreated over 10 days |
| **Timeline** | Mars calendar above the line (northern seasons, Ls, Mars Year), Earth calendar below (months, days), daily coverage strip |

## Data pipeline

Numeric data are resampled to one grid: 720 × 360, 0.5°, row 0 = north, col 0 = 180° W (`scripts/lib/grid.mjs`).
Each fetch script writes **day planes** (Float32, cached in `scripts/.cache/planes/`); `build-datasets.mjs` turns
them into the shipped datasets (`src/assets/data/datasets/<id>/meta.json` + `chunk-NN.bin.gz`, Uint8 planes
`value`, `cap`, optional `dust`, `co2`). Picture datasets live in `src/assets/data/imagery/<dir>/` (one WebP per day,
0.25°, and `index.json`); `imagery/index.json` is the short list the app reads at start.

| Script | Source | Notes |
|---|---|---|
| `npm run fetch:clouds -- --my 34,35,36 --planes 36 --climatology` | MRO MARCI ice clouds, MSSS/SSI ([Wolff et al. 2019](https://doi.org/10.1016/j.icarus.2019.05.041)) | Daily τ ice (320 nm) + cap mask. Also builds the 72-bin (5° Ls) climatology in `src/assets/data/climatology/` used by gap modes D/E and the estimated caps. Archive ends Dec 2022. |
| `npm run fetch:exi -- --from 2025-11-01 --to 2025-12-31` | Hope EXI L2a, F320 (EMM SDC, account in `.env`) | Each full-disk image is projected with its per-pixel LAT/LONG; cloud index = brightness ÷ the image's median brightness for the same incidence × emission geometry (|lat| < 50°). A relative index, not optical depth. Zero is the image's typical brightness (the shipped index clips at it), so thin haze over the whole disk does not show. A period-wide clear-sky reference was tried and not adopted: it agreed less well with the MARCI climatology. |
| `npm run fetch:mcs -- --from 2025-11-01 --to 2025-12-31` | MRO MCS DDR v6 (PDS Atmospheres) | Daytime H₂O ice and dust columns splatted with a 1.6° Gaussian. CO₂: MCS publishes no CO₂-ice retrievals for this period, so the field is the coldest margin to the CO₂ frost point over each temperature profile (James et al. 1992), as an index. ~20 MB per 4-hour file; the server gives ~2 MB/s. |
| `npm run fetch:iuvs -- --from 2025-10-01 --to 2025-12-05 --orbits 2` | MAVEN IUVS L1B apoapse MUV (PDS Atmospheres) | Scan swaths projected from per-pixel corner lat/lon; index = 280–315 nm radiance ÷ fitted Minnaert surface model (with quadratic terms); swath-edge integrations, the limb/terminator rim and slivers are dropped, so scan seams no longer show as bright lines. ~0.16 GB per day at 2 orbits/day. Last data 5 Dec 2025. A per-orbit flat field across the 50 slit pixels (median ratio to the surface model, about 10% peak-to-peak) is divided out to remove stripes along the scans; it can also remove a little of any smooth haze gradient across a scan. Neighbouring swaths are then gain-matched from their overlaps (±10% cap), narrow per-swath slit stripes seen in both halves of a swath are corrected (±8% cap), and swath edges are down-weighted in the overlaps; this can also remove real differences between swaths and thin features along a scan. |
| `npm run fetch:iuvs-color` | MAVEN IUVS L1B apoapse MUV (the swaths cached by `fetch:iuvs`) | MAVEN UV colour: daily false-colour pictures from three mid-UV bands, stretched per orbit; colour weights, tan tint and white limb are aesthetic, chroma fades to neutral for SZA 55–75°, gaps up to ~3.5° between scans are interpolated; per orbit and channel the per-slit-pixel median is removed, swaths are gain-matched from their overlaps (±10% cap) and interior pixels are preferred where swaths overlap (this can also remove real gradients along the slit and differences between swaths). Display imagery, not a measurement. |
| `node scripts/fetch-tes.mjs` | MGS TES aerosol optical depths, PDS Atmospheres ([doi:10.17189/kwez-jq47](https://doi.org/10.17189/kwez-jq47); the DOI record lists CC0 1.0) | `tes-my25`, 1–31 Jan 2001. Daytime nadir retrievals; absorption optical depth, ice 12.1 µm, dust 9.3 µm, no scattering. Uncertainty > 0.1 dropped (829). Each 0.5° cell averages retrievals within 1.5° (tracks about 3° wide, the footprint is a few km); no gap filling; caps are the MY34–36 average. About 40 MB download. Writes the dataset and its `datasets/index.json` entry. |
| `node scripts/fetch-moc.mjs` | MGS MOC Mars Daily Global Maps, Wang & Ingersoll, CC0 ([doi:10.7910/DVN/WWRT1V](https://doi.org/10.7910/DVN/WWRT1V)) | `moc-my25` pictures on 0.25°, January 2001. The maps give Ls, not a date: day N = N January. Brightness step at 60°; 31 Jan lacks the north polar map. About 170 MB download. |
| `node scripts/build-moments.mjs` | the cached IUVS L1B and EXI L2a files (offline) | `src/assets/data/moments.json`: scan start and end per IUVS orbit and the time of each EXI image, for Day and night. |
| `node scripts/build-vmc-imagery.mjs` | the pictures in `src/assets/data/vmc/` (offline) | `vmc-2025` pictures on 0.25°, one per day. CC BY-NC 3.0 IGO. |
| `node scripts/fetch-acs.mjs` | ACS-MIR water-ice cloud profiles, Stcherbinine & Petzold, Zenodo [doi:10.5281/zenodo.24943834](https://doi.org/10.5281/zenodo.24943834), CC BY-SA 4.0, no login | `src/assets/data/profiles/acs-2025/profiles.json` (at most one month; default 6 Nov – 5 Dec 2025, which holds 9 profiles). Converted and subset only; the file is CC BY-SA 4.0 too. `profiles/index.json` lists the dataset. |
| `npm run fetch:mcs-profiles` | MRO MCS DDR v6 (PDS Atmospheres) | Cloud heights (MCS): daily zonal means of ice and dust opacity and temperature in 3° latitude × 2 km height bins (day and night), heights above the local surface; 1 Nov – 19 Dec 2025. |
| `npm run fetch:wind` | OpenMARS continuous MY28-35, The Open University ([DOI](https://doi.org/10.21954/ou.rd.24573205.v3), CC BY 4.0), [Holmes et al. 2020](https://doi.org/10.1016/j.pss.2020.104962) | Model wind, not a measurement: for each 2025 day the sol of MY33 nearest in Ls, sol-mean u and v on a 3° grid at the lowest level and 25 km above the ground. About 1.6 GB of downloads; output about 1.1 MB. |
| `npm run build:datasets` | — | Builds all datasets; the merged one uses EXI where it observed and MCS elsewhere, mapped onto the EXI scale by quantile matching over the period. Datasets it does not build (TES) keep their `datasets/index.json` entries. |
| `node scripts/fetch-vmc.mjs` | Mars Express VMC calibrated images, ESA PSA data set `MEX-M-VMC-3-RDR-EXT9-V1.0`, read without login from the [NASA PDS Geosciences mirror](https://pds-geosciences.wustl.edu/missions/mars_express/vmc.htm). Credit ESA, A. Sanchez-Lavega, CC BY-NC 3.0 IGO | Fetch, register, build and review sheets (each step re-runnable; about 200 MB on a cold cache). Not part of CI. |
| `npm run fetch:rovers` | NASA MMGIS | Daily in CI (`update-rovers.yml`). |
| `npm run fetch:basemap` | USGS HRSC/MOLA hillshade; MOLA elevation grid ([MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html), NASA PDS, [Smith et al. 2001](https://doi.org/10.1029/2000JE001364)) | Once. |
| `npm run build:hero` | the app's own globe | Re-takes the landing page's picture (`src/assets/figures/hero-{900,1600}.jpg`) from the running dev server with headless Chrome or Edge. The data shown is set in the script and in `src/app/core/constants/hero.ts`. |
| `npm run build:og-image` | MOLA grid and MARCI clouds | Redraws the social preview `src/assets/og-image.png` (`scripts/build-og-image.mjs`). |

### EMM SDC account

The Emirates Mars Mission Science Data Center needs a free account. Put it in a git-ignored `.env`:

```
EMM_SDC_USER=...
EMM_SDC_EMAIL=...
EMM_SDC_PASSWORD=...
```

`scripts/lib/emm-client.mjs` logs in (AWS Cognito hosted UI → OAuth code → token), lists and downloads.
Also available there and not used yet: EMIRS L3 grids (ice/dust/vapour on the same 0.5° grid, Sep 2023 –
Mar 2025) and EMUS.

## Fonts

Self-hosted under `src/assets/fonts`, both SIL OFL 1.1: **Chakra Petch** (display text; `chakra-petch-OFL.txt`) and **Inter** (descriptions and longer text; `OFL.txt`).

## Caveats

- **Licence:** MSSS publishes the ice-cloud maps without an explicit licence and asks for the paper to be cited.
  Confirm redistribution with the authors before publishing. EMM data are public after registration; check
  the EMM SDC terms for redistribution of derived maps.
- **VMC licence:** the pictures are shown as CC BY-NC 3.0 IGO (non-commercial). The archive's own catalogue gives a
  citation but no licence text; confirm the terms with ESA / the VMC team before publishing.
- **ACS licence:** CC BY-SA 4.0 (share-alike): credit A. Stcherbinine & G. Petzold (2026), TGO/ACS MIR, with links to
  the record and the licence, and say the data were converted and subset. Our converted `profiles.json` and the charts
  are CC BY-SA 4.0 too. ACS gives few points, often polar.
- **Samples:** TES, MOC and VMC are one month each. TES absorption optical depth is not comparable with MARCI's
  UV optical depth or MCS column opacities.
- The EXI index and the merged index are relative scales, not physical optical depths.
- The CO₂ layer marks cloud-forming conditions, not observed CO₂ clouds.
