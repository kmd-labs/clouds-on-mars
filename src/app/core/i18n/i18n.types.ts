export type Lang = 'en' | 'pl';

/**
 * Every user-facing text of the application in one language.
 * Add new translation keys here first so TypeScript enforces parity across en.ts and pl.ts.
 */
export interface Dict {
  htmlLang: string;
  docTitle: string;
  langName: string;

  // Top HUD & Navigation
  settingsTitle: string;
  themeLabel: string;
  themeLight: string;
  themeDark: string;
  changeLanguage: string;
  chooseView: string;
  stageAriaLabel: string;

  // Bottom Dock & Glossary
  timelineLabel: string;
  glossary: string;
  glossaryDesc: string;
  close: string;

  // Application-specific keys (add below in both en.ts and pl.ts):
  dataset: string;
  options: string;
  introOpen: string;
  entry: {
    lookTitle: string;
    lookKinds: { light: string; dark: string };
    lookNames: { light: string; dark: string };
    lookNotes: { light: string; dark: string };
    lookPick: string;
    lookChange: string;
    scroll: string;
    skip: string;
    outline: string;
    cta: string;
    prev: string;
    next: string;
    close: string;
  };
  compare: string;
  compareNone: string;
  compareHint: string;
  datasetShort: Record<string, string>;
  datasetDesc: Record<string, string>;
  tabs: { data: string; look: string; layers: string };
  loadingDay: string;
  legendKeys: string;
  shortcuts: string;
  shortcutsBody: string;
  viewLabel: string;
  viewGlobe: string;
  regionBack: string;
  regionPrev: string;
  regionNext: string;
  regionHighlight: string;
  regionBest: string;
  regionInSeason: string;
  regionJump: string;
  regionNoSeason: string;
  mapHint: string;
  datasetGroups: { recent: string; archive: string };
  style: string;
  basemap: string;
  basemapNames: { red: string; grey: string; contrast: string; topo: string };
  basemapHints: { red: string; grey: string; contrast: string; topo: string };
  styleNames: { natural: string; ice: string; viridis: string; cividis: string; bands: string };
  styleHints: { natural: string; ice: string; viridis: string; cividis: string; bands: string };
  play: string;
  pause: string;
  prevDay: string;
  nextDay: string;
  speed: string;
  daysPerSecond: string;
  layers: string;
  layerClouds: string;
  layerCaps: string;
  layerRovers: string;
  layerLanders: string;
  layerRegions: string;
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
  regionOpen: string;
  species: string;
  speciesNames: { h2o: string; co2: string; dust: string };
  speciesHints: { h2o: string; co2: string; dust: string };
  speciesUnavailable: string;
  gaps: string;
  gapNames: { raw: string; A: string; C: string; D: string; E: string };
  gapHints: { raw: string; A: string; C: string; D: string; E: string };
  gapNeedsH2o: string;
  windowDays: string;
  days: string;
  marsYear: string;
  marsYearShort: string;
  solShort: string;
  driven: string;
  seasons: { spring: string; summer: string; autumn: string; winter: string };
  northernPrefix: string;
  northernShort: string;
  aphelionSeason: string;
  coverage: string;
  coverageHint: string;
  mean: string;
  earth: string;
  mars: string;
  loading: string;
  loadError: string;
  legendThin: string;
  legendThick: string;
  legendNoData: string;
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
  glossaryBody: string;
}
