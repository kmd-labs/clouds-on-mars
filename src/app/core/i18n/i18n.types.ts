import { ExtraDict } from './extra.types';
import type { HowId } from '../constants/how-pages';
export type Lang = 'en' | 'pl';

/**
 * Every user-facing text of the application in one language.
 * Add new translation keys here first so TypeScript enforces parity across en.ts and pl.ts.
 */
/** What a picture dataset says about itself. */
export interface PictureText {
  /** Legend: name, what the colours mean, and the status, credit and licence line. */
  title: string;
  body: string;
  /** Plain words under the title: what is seen, when, and why parts are empty. `body` goes behind the (i). */
  see: string;
  /** The same for one scan at a time. */
  seeShot?: string;
  note: string;
  /** Behind the legend's (i), also added to the dataset's description in the Data menu. */
  about: string;
  /** Why there is only one layer, no seasonal mean and no gap filling. */
  layer: string;
  noBaseline: string;
  gapOff: string;
  /** In the Analysis pill's summary. */
  short: string;
  /** Instead of "No observations ..." where days without a picture are not days without observations. */
  noObsDay?: string;
  noObsRange?: string;
  gapLabel?: string;
}

export interface Dict extends ExtraDict {
  htmlLang: string;
  docTitle: string;
  langName: string;

  // Top HUD & Navigation
  changeLanguage: string;
  stageAriaLabel: string;

  // Bottom Dock & Glossary
  timelineLabel: string;
  glossary: string;
  glossaryDesc: string;
  close: string;

  // Application-specific keys (add below in both en.ts and pl.ts):
  dataset: string;
  introOpen: string;
  panel: {
    sheetExpand: string;
    sheetCollapse: string;
    retry: string;
    coverageTitle: string;
    covObserved: string;
    covEstimated: string;
    covMissing: string;
    covCells: string;
    covOfTotal: string;
    covShowDetail: string;
    covHideDetail: string;
    covEstimatedHint: string;
    legendInterp: { tau: string; tauIr: string; index: string; co2: string; dust: string };
    legendUnit: { tau: string; tauIr: string; index: string; co2: string; dust: string };
    legendRange: string;
    prevObs: string;
    nextObs: string;
    noObsRange: string;
    noObsDay: string;
    noObsFrom: string;
    emptyNotMeasured: string;
    emptyNoObs: string;
    emptyNoObsFilled: string;
    gapLabel: string;
    qualityObserved: string;
    qualityEstimated: string;
    qualityDerived: string;
    source: string;
    legendTitle: string;
    unit: string;
    dimensionless: string;
    variables: { h2o: { tau: string; tauIr: string; index: string }; co2: string; dust: string };
    instruments: Record<string, string>;
    /** "Seasonal baseline · Ls {from}–{to}° · average of {days} of {source}"; {days} is built from `dayCount`. */
    baselineLine: string;
    /** 30-day window: "Seasonal baseline · 30 days around {date} (Ls {from}–{to}°) · average of {days} of {source}, lightly smoothed". */
    baselineLine30: string;
    /** Plural forms of "N days" ({n} = the count), picked with Intl.PluralRules. */
    dayCount: { one: string; few: string; other: string };
    /** Coverage footnote in baseline mode; {n} = mean days observed per observed cell. */
    covBaselineNote: string;
    /** The texts of each picture dataset (no numbers, no colour scale), by dataset id. */
    pictures: Record<string, PictureText>;
    /**
     * "What you see", under a colour bar: what the colours mean, when it was seen and why parts are empty.
     * `{shade}` is how a place without a value looks on the planet on screen.
     */
    see: {
      colour: { tau: string; tauIr: string; index: string; co2: string; dust: string };
      when: { marci: string; mcs: string; co2: string; tes: string; exi: string; iuvs: string; exiShot: string; iuvsShot: string; mix: string; mixUv: string; split: string; base: string };
      empty: { day: string; scan: string; image: string; track: string; base: string; filled: string };
      shaded: string;
      hatched: string;
    };
    /** The button that opens the dock's lower block. */
    scales: string;
    /** Short words beside it while it is closed. */
    flags: { estimated: string; derived: string; base: string; wind: string };
    /** Under the legend of the cloud heights chart: which way it looks. */
    sideView: string;
    /** Datasets whose layer is not the generic quantity of its kind: its own name, unit and hint, by dataset id. */
    layerText: Record<string, Partial<Record<'h2o' | 'dust', { name: string; interp: string; unit: string; hint: string }>>>;
    /** Added to the legend (i) of a dataset. */
    datasetNote: Record<string, string>;
    /** Added to the legend (i) of the relative indices: what zero means. */
    legendIndexZero: string;
  };
  /** Captions of the three header pills (and of the sections of the phone settings sheet). */
  menus: { dataset: string; analysis: string; visual: string };
  /** The Visual panel: view and what is drawn on top. */
  visual: {
    view: string;
    views: { globe: string; map: string; heights: string };
    viewHints: { globe: string; map: string; heights: string };
    show: string;
    /** Top of the colour scale of the UV cloud index, and its (i) text. */
    cloudScale: string;
    cloudScaleHint: string;
  };
  /** Opacity sliders of the Visual panel: cloud maps (data) and photos (pictures). */
  opacity: { title: string; hint: string; maps: string; photos: string };
  /** Automatically detected cloud shapes: the outlines of a day and the map of how often they appear. */
  shapes: {
    /** The switch under Show, its (i) text and the name beside an outline. */
    toggle: string;
    toggleHint: string;
    labels: { disk: string; wave: string };
    /** Shared by both (i) texts: who detects, what is missed, how accurate. */
    about: string;
    /** The occurrence section: heading, switches and (i) text. */
    title: string;
    off: string;
    classes: { disk: string; wave: string };
    period: string;
    periods: { season: string; year: string };
    mapHint: string;
    /** Why a control is disabled. */
    /** `dataset`: MCS; `other`: any other dataset without detections. */
    blocked: { species: string; baseline: string; dataset: string; other: string };
    loading: string;
    error: string;
    /** The day's count; forms by Intl.PluralRules, {n} = count. */
    count: { disk: Record<'one' | 'few' | 'many' | 'other', string>; wave: Record<'one' | 'few' | 'many' | 'other', string> };
    none: string;
    notAnalysed: string;
    wavesSkipped: string;
    /** Twilight clouds: a list checked by eye (scripts/build-twilight.mjs), only for the MAVEN datasets. */
    twilight: {
      /** Beside an outline; {km} = minimum height. */
      label: string;
      /** Part of the day's count; {n} = count. */
      count: Record<'one' | 'few' | 'many' | 'other', string>;
      /** The link to the closest listed day; {date}. */
      nearest: string;
      /** Turns the planet to the day's clouds. */
      show: string;
      infoLabel: string;
      /** One day: {date}, {time} (UTC), {sizes}, {km}, {sza}. */
      info: string;
      /** Said once after it. */
      caveat: string;
      /** In place of `shapes.none` on a MAVEN day, where only disks are detected: it must not speak for twilight. */
      noDisks: string;
    };
    /** Legend of the occurrence map. */
    legendName: { disk: string; wave: string };
    legendInterp: string;
    legendSource: string;
    /** How cells without enough analysable days look: veiled, or hatched on the dark planet. */
    noData: string;
    noDataHatched: string;
  };
  /** Windows beside the globe that can be put away; {name} = the window's name. */
  windows: { hide: string; hideName: string; show: string };
  minimap: { title: string; alt: string };
  /** The day-night boundary: the switch, the readout of its moment and the explanation. */
  terminator: {
    toggle: string;
    prefix: string;
    sources: { vmc: string; iuvs: string; exi: string; acs: string };
    scanAbout: (from: string, to: string) => string;
    about: string;
    previous: string;
    next: string;
    step: (i: number, n: number) => string;
    none: string;
    error: string;
    blocked: { heights: string; baseline: string; occurrence: string; marci: string; tes: string; moc: string; mcs: string };
  };
  /** Mars Express VMC photos: the switch, the photo card and the enlarged view. */
  vmc: {
    /** The window's short name. */
    window: string;
    toggle: string;
    /** The (i) text: what the photos are, how they are placed, what to expect. */
    about: string;
    blocked: { heights: string; baseline: string; occurrence: string };
    /** The same window when the chosen dataset is these photos: its (i), its note and the switch's hint. */
    aboutDataset: string;
    dataset: string;
    toggleDataset: string;
    title: string;
    sameDay: string;
    /** {t} = "23 min" or "6 h". */
    exiLater: string;
    exiEarlier: string;
    /** {km} = the picture's placement error. */
    accuracy: string;
    /** Added for pictures mapped beyond the usual limit. */
    wide: string;
    light: string;
    source: string;
    showGlobe: string;
    showMap: string;
    previous: string;
    next: string;
    enlarge: string;
    /** {time} = UTC time of one of a day's two photos. */
    pick: string;
    expand: string;
    collapse: string;
    none: string;
    /** {date} = short date. */
    nearest: string;
    /** {from} and {to} = short dates. */
    outside: string;
    open: string;
    loading: string;
    error: string;
    viewerNote: string;
  };
  /** 2D map scale bar: where its east-west length holds. {lat} = "30°N". */
  /** ExoMars TGO ACS profiles: the switch, the PROFILE window, its chart and the markers on the planet. */
  acs: {
    window: string;
    title: string;
    toggle: string;
    toggleDataset: string;
    /** The (i) text: what a profile is, how to read it, source and licence. */
    about: string;
    blocked: { heights: string; baseline: string; occurrence: string };
    /** {time} = local solar time. */
    local: string;
    terminator: { morning: string; evening: string };
    note: string;
    /** The source, as it asks to be credited, and what was done to the data (before the licence link). */
    credit: string;
    adapted: string;
    showGlobe: string;
    showMap: string;
    previous: string;
    next: string;
    expand: string;
    collapse: string;
    none: string;
    nearest: string;
    outside: string;
    open: string;
    loading: string;
    error: string;
    axisAltitude: string;
    axisAltitudeShort: string;
    axisExtinction: string;
    keyIce: string;
    keyNoIce: string;
    keyError: string;
    radius: string;
    chartSummary: string;
    marker: string;
    markerTitle: string;
    /** The dock's key to the two kinds of ring. */
    keyDay: string;
    keyOther: string;
    /** Why a layer or comparison control is off for the dataset of single profiles. */
    noLayer: string;
    noCompare: string;
  };
  map: { scaleEquator: string; scaleAt: string };
  /** The Analysis panel: atmospheric layer, analysis and gap filling. */
  mode: {
    analysis: string;
    gaps: string;
    layer: string;
    /** Pill summary: analysis, then the layer ("Day by day · H₂O ice"). */
    short: { day: string; base: string; shot: string };
    /** Window switcher of the seasonal baseline (the group label and the two options). */
    baselineWindow: string;
    baselineWindows: { w10: string; w30: string };
    layerShort: { h2o: string; co2: string; dust: string };
  };
  landing: {
    appName: string;
    navLabel: string;
    nav: { overview: string; clouds: string; earth: string; data: string; refs: string };
    langLabel: string;
    toMap: string;
    /** The same button on phones, where the bar has room for one word. */
    toMapShort: string;
    read: string;
    /** `{archive}` and `{recent}` are the periods, computed from the data files. */
    lead: string;
    byline: string;
    figure: string;
    /** Caption of the hero picture; `{date}`, `{my}`, `{ls}` say which data it shows. */
    heroCaption: string;
    heroAlt: string;
    today: { title: string; line: string; note: string; orbit: string; lsName: string; perihelion: string; aphelion: string };
    clouds: { title: string };
    cycle: { alt: string; axes: string; scale: string; blank: string; caption: string };
    day: {
      title: string;
      exi: string;
      iuvs: string;
      colour: string;
      mcs: string;
      axes: string;
      indexScale: string;
      mcsScale: string;
      blank: string;
      caption: string;
      alt: { exi: string; iuvs: string; colour: string; mcs: string };
    };
    earth: {
      title: string;
      tableCaption: string;
      quantity: string;
      mars: string;
      earth: string;
      sources: string;
      heightsTitle: string;
      heightsAxis: string;
      heightsCaption: string;
      heightsCta: string;
      analoguesTitle: string;
      analoguesLead: string;
      analogueMars: string;
      analogueEarth: string;
      difference: string;
      airTitle: string;
      airCaption: string;
      airEarth: string;
      airMars: string;
      airAriaEarth: string;
      airAriaMars: string;
      hadley: string;
      ferrel: string;
      polar: string;
      marsCell: string;
      rises: string;
      sinks: string;
    };
    data: {
      title: string;
      lead: string;
      datasetsCaption: string;
      dataset: string;
      quantity: string;
      period: string;
      days: string;
      coverage: string;
      coverageNote: string;
      loading: string;
      error: string;
    };
    refs: {
      title: string;
      limitationsTitle: string;
      creditsTitle: string;
      licence: string;
      pending: string;
      citeTitle: string;
      cite: string;
      listTitle: string;
      listNote: string;
      back: string;
      doi: string;
      link: string;
      corrections: string;
      source: string;
      affiliation: string;
    };
  };
  /** The buttons to the introduction's subpages (their text is in how-pages-content.ts). */
  how: { heading: string; titles: Record<HowId, string> };
  compare: string;
  compareNone: string;
  compareHint: string;
  compareDate: string;
  compareDateHint: string;
  comparePinned: string;
  comparePinPrev: string;
  comparePinNext: string;
  datasetShort: Record<string, string>;
  /** Instrument type of a dataset, the first words of its tooltip. */
  datasetType: { mixUv: string; merged: string; camera: string; sounder: string; spectrograph: string; imagery: string; archive: string; irSpectrometer: string; wideAngle: string; photos: string; profiles: string };
  datasetDesc: Record<string, string>;
  loadingDay: string;
  legendKeys: string;
  shortcuts: string;
  shortcutsBody: string;
  /** "Cloud heights" view: latitude x height sections of MRO MCS profiles, compared with Earth. */
  heights: {
    quantityLabel: string;
    ice: string;
    dust: string;
    temp: string;
    timeLabel: string;
    day: string;
    night: string;
    dayHint: string;
    nightHint: string;
    axisLat: string;
    axisHeight: string;
    north: string;
    south: string;
    earth: string;
    mars: string;
    cumulus: string;
    cirrus: string;
    everest: string;
    noctilucent: string;
    olympus: string;
    legendIce: string;
    legendDust: string;
    legendTemp: string;
    belowDetection: string;
    /** Plain-language legend: title, three level words (low/mid/high) and the technical unit as a footnote. */
    simpleIce: string;
    simpleDust: string;
    simpleTemp: string;
    iceLevels: [string, string, string];
    dustLevels: [string, string, string];
    noData: string;
    frost: string;
    source: string;
    marginRow: string;
    profilesRow: string;
    /** In the box on a bin: profiles averaged there, and where its ± comes from. */
    averagedRow: string;
    plusMinus: string;
    withinError: string;
    marginNoError: string;
    emptyTitle: string;
    emptyBody: string;
    emptyButton: string;
    switchedNote: string;
    loading: string;
    loadError: string;
    aboutButton: string;
    aboutTitle: string;
    about: string;
    earthCaption: string;
    chartAria: string;
    latHeight: string;
  };
  datasetGroups: { recent: string; archive: string };
  style: string;
  basemap: string;
  basemapNames: { red: string; contrast: string; topo: string; briefing: string; 'briefing-mars': string; none: string };
  basemapHints: { red: string; contrast: string; topo: string; briefing: string; 'briefing-mars': string; none: string };
  styleNames: { natural: string; ice: string; viridis: string; cividis: string; bands: string };
  styleHints: { natural: string; ice: string; viridis: string; cividis: string; bands: string };
  /** The Ice scale on the dark briefing planets, where it runs from deep to pale. */
  styleHintIceDark: string;
  play: string;
  pause: string;
  animation: string;
  animationHint: string;
  follow: string;
  followHint: string;
  prevDay: string;
  nextDay: string;
  speed: string;
  daysPerSecond: string;
  playbackHint: string;
  layerClouds: string;
  layerCaps: string;
  layerRovers: string;
  layerLanders: string;
  objRoverActive: string;
  objLanderPast: string;
  objLanded: string;
  objSite: string;
  objNow: string;
  objEnded: string;
  objYears: string;
  objDays: string;
  objPhotos: string;
  objCredit: string;
  objZoom: string;
  objMission: string;
  speciesNames: { h2o: string; co2: string; dust: string };
  speciesHints: { h2o: string; co2: string; dust: string };
  displayModeNames: { day: string; base: string; shot: string };
  displayModeHints: { day: string; base: string; shot: string };
  /** "Shot by shot": one frame per MAVEN scan ('scan') or Hope image ('image') instead of per day. */
  shots: {
    /** The (i) of Analysis, after displayModeHints.shot: what one shot is. */
    about: { scan: string; image: string };
    of: { scan: (n: number, of: number) => string; image: (n: number, of: number) => string };
    previous: { scan: string; image: string };
    next: { scan: string; image: string };
    timeline: { scan: string; image: string };
    previousDay: string;
    nextDay: string;
    perSecond: string;
    playbackHint: string;
    animationHint: string;
    gapOff: string;
    coverageTitle: string;
    coverageNote: string;
    empty: string;
    dayNotice: string;
    pinPrevious: string;
    pinNext: string;
    wholeDay: string;
    shapesBlocked: string;
    occurrenceOff: string;
    twilightOther: string;
    terminator: { scan: string; image: string; notVmc: string };
  };
  baselineHint: string;
  baselineUnavailable: string;
  gapOffBaseline: string;
  speciesUnavailable: string;
  /** Under the layer buttons: "{list}" are the layers that are greyed out. */
  speciesOffNote: string;
  gaps: string;
  gapNames: { raw: string; A: string; C: string; D: string; E: string };
  gapHints: { raw: string; A: string; C: string; D: string; E: string };
  gapNeedsH2o: string;
  windowDays: string;
  days: string;
  marsYear: string;
  marsYearShort: string;
  solShort: string;
  /** Loading-screen status lines while the first cloud map is fetched and drawn. */
  mapDownload: { message: string; page: string; reload: string };
  splashStatus: { intro: string; data: string; map: string };
  driven: string;
  seasons: { spring: string; summer: string; autumn: string; winter: string };
  northernPrefix: string;
  /** Season names with "northern" agreed in gender (pl: północna wiosna, północne lato). */
  seasonsNorthern: { spring: string; summer: string; autumn: string; winter: string };
  northernShort: string;
  aphelionSeason: string;
  coverageHint: string;
  earth: string;
  mars: string;
  loading: string;
  loadError: string;
  legendThin: string;
  legendThick: string;
  legendNoData: string;
  legendNoDataHatched: string;
  legendFilled: string;
  legendModel: string;
  legendCap: string;
  legendCapGrow: string;
  legendCapShrink: string;
  dataSources: string;
  sourcesIntro: string;
  sourceStatus: { 'in-app': string; available: string; archive: string; limited: string };
  sourceCoverage: string;
  sourceLatency: string;
  sourceMethod: string;
  sourceAccess: string;
  sourceShow: string;
  sourceShowing: string;
  sourceWebsite: string;
  sourceNotInApp: string;
  sourceRefs: string;
  glossaryTerms: { term: string; def: string }[];
  glossaryWind: { term: string; def: string };
  wind: {
    label: string;
    hint: string;
    on: string;
    height: string;
    levels: { sfc: string; cld: string };
    levelHints: { sfc: string; cld: string };
    loading: string;
    error: string;
    legendTitle: string;
    legendNote: string;
    /** Always shown under the legend: a model of another year, not a measurement of the day. */
    notice: string;
    /** Why the switch is off. */
    blocked: { baseline: string; period: string };
    legendStatic: string;
    legendCalm: string;
    legendStrong: string;
    ms: string;
    kmh: string;
    levelLine: { sfc: string; cld: string };
  };
}
