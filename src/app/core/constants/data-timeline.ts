// Written by scripts/build-data-timeline.mjs from src/assets/data: do not edit. The days each dataset has data.

/** Runs of consecutive days with data: [first day, number of days]. */
export interface TimelineSet {
  runs: [string, number][];
  /** Datasets of single profiles: how many. */
  profiles?: number;
}

/** What the public archive holds: first and last month. */
export interface ArchivePeriod {
  from: string;
  to: string;
  /** Still being extended. */
  open?: boolean;
  /** The lists of KMD Labs have no archive of their own: the data they could be made from. */
  source?: string;
}

// Checked 2027-01-01 against the archives and their documentation.
export const TIMELINE_ARCHIVE: Record<string, ArchivePeriod> = {
  // first and last observation of ACS-MIR_coord_profiles_2026-08-10.csv, 2018-04-22 and 2026-04-17
  // https://doi.org/10.5281/zenodo.24943834
  'acs-2025': {from: '2018-04', to: '2026-04'},
  // first release covers 9 Feb to 22 May 2021 (press coverage); end: 17 January 2026, from a logged-in listing of the
  // EMM SDC, checked December 2026
  // https://sdc.emiratesmarsmission.ae/
  'exi-2025': {from: '2021-02', to: '2026-01', open: true},
  // L1B apoapse mid-UV files: first 2014-10-18, last 2025-12-05 (contact lost 6 Dec 2025)
  // https://atmos.nmsu.edu/PDS/data/PDS4/MAVEN/iuvs_calibrated_bundle/l1b/disk/
  'iuvs-2025': {from: '2014-10', to: '2025-12'},
  // made from the same files as iuvs-2025
  'iuvs-color-2025': {from: '2014-10', to: '2025-12'},
  // first file of MY28 (2006, day 314) and last of MY36 (2022, day 360); no index for MY27 or MY37
  // https://asimov.msss.com/mro_marci_iceclouds/docs/cld_daily/my28/clouds_index_my28.html and .../my36/clouds_index_my36.html
  'marci-my36': {from: '2006-11', to: '2022-12'},
  // DDR volumes: MROM_2001 begins with 2006/200609, MROM_2239 holds 202607, no later volume has data
  // https://atmos.nmsu.edu/PDS/data/MROM_2001/DATA/2006/ and https://atmos.nmsu.edu/PDS/data/MROM_2239/DATA/2026/
  'mcs-2025': {from: '2006-09', to: '2026-07', open: true},
  // made here: at least one of exi-2025 and mcs-2025
  'mix-2025': {from: '2006-09', to: '2026-07', open: true},
  // made here: at least one of exi-2025 and iuvs-2025
  'mix-uv-2025': {from: '2014-10', to: '2026-01', open: true},
  // daily maps m02 to s23; months worked out from the Ls of the first day of m02 (150.2, 1999) and the last of s23 (121.5, 2006)
  // https://lweb.cfa.harvard.edu/atmosphere/MARS/moc/ (same set as https://doi.org/10.7910/DVN/WWRT1V)
  'moc-my25': {from: '1999-06', to: '2006-10'},
  // source maps of the statistics: as marci-my36
  'shapes': {from: '2006-11', to: '2022-12', source: 'MRO MARCI'},
  // start and stop time of the IR aerosol optical depth collection label, 1999-02-28 to 2004-08-31
  // https://atmos.nmsu.edu/PDS/data/PDS4/mgs_tes_atmos_dust-ice/data_IR_Aerosol_Optical_Depth/collection_mgs_tes_atmos_dust-ice_data_derived_ir-aerosol-optical-depth.xml
  'tes-my25': {from: '1999-02', to: '2004-08'},
  // source data of the list: as iuvs-2025
  'twilight': {from: '2014-10', to: '2025-12', source: 'MAVEN IUVS'},
  // ESA PSA table psa.epn_core, VMC with target Mars: first 2007-01-29, last 2025-12-17
  // https://archives.esac.esa.int/psa/epn-tap/tap/sync and https://pds-geosciences.wustl.edu/missions/mars_express/vmc.htm
  'vmc-2025': {from: '2007-01', to: '2025-12', open: true}
};

/** The axis: from 1 January of `from` to 1 January of `to`. */
export const TIMELINE_YEARS: { from: number; to: number } = {from: 1999, to: 2027};

export const TIMELINE_SETS: Record<string, TimelineSet> = {
  'acs-2025': {runs: [['2025-11-24', 6], ['2025-12-01', 1], ['2025-12-03', 1], ['2025-12-05', 1]], profiles: 9},
  'exi-2025': {runs: [['2025-11-06', 25], ['2025-12-02', 10], ['2025-12-13', 6], ['2025-12-20', 2], ['2025-12-25', 1]]},
  'iuvs-2025': {runs: [['2025-10-01', 35], ['2025-11-07', 29]]},
  'iuvs-color-2025': {runs: [['2025-10-01', 35], ['2025-11-07', 29]]},
  'marci-my36': {runs: [['2021-02-08', 34], ['2021-03-20', 5], ['2021-03-29', 3], ['2021-04-11', 124], ['2021-08-24', 59], ['2021-10-23', 32], ['2021-11-25', 2], ['2021-12-16', 212], ['2022-07-17', 13], ['2022-08-05', 26], ['2022-09-01', 44], ['2022-10-21', 13], ['2022-11-07', 50]]},
  'mcs-2025': {runs: [['2025-11-01', 41], ['2025-12-13', 6]]},
  'mix-2025': {runs: [['2025-11-01', 41], ['2025-12-13', 6], ['2025-12-20', 2], ['2025-12-25', 1]]},
  'mix-uv-2025': {runs: [['2025-10-01', 35], ['2025-11-06', 36], ['2025-12-13', 6], ['2025-12-20', 2], ['2025-12-25', 1]]},
  'moc-my25': {runs: [['2001-01-01', 31]]},
  'shapes': {runs: [['2017-05-06', 20], ['2017-05-30', 52], ['2017-07-29', 3], ['2017-08-08', 37], ['2017-09-15', 137], ['2018-02-01', 15], ['2018-03-03', 28], ['2018-04-01', 27], ['2018-05-01', 30], ['2018-06-01', 62], ['2018-08-04', 73], ['2018-11-02', 25], ['2018-12-01', 270], ['2019-09-01', 170], ['2020-02-28', 47], ['2020-04-22', 52], ['2020-06-19', 117], ['2020-10-20', 145], ['2021-03-20', 5], ['2021-03-29', 3], ['2021-04-11', 124], ['2021-08-24', 59], ['2021-10-23', 32], ['2021-11-25', 2], ['2021-12-16', 212], ['2022-07-17', 13], ['2022-08-05', 26], ['2022-09-01', 44], ['2022-10-21', 13], ['2022-11-07', 50]]},
  'tes-my25': {runs: [['2001-01-01', 31]]},
  'twilight': {runs: [['2025-12-01', 3]]},
  'vmc-2025': {runs: [['2025-11-06', 1], ['2025-11-09', 5], ['2025-11-15', 1], ['2025-11-17', 3], ['2025-11-22', 1], ['2025-11-25', 2], ['2025-11-29', 5], ['2025-12-05', 1]]}
};
