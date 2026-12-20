import { Lander } from '../models/clouds.model';

/**
 * Landing sites of missions that reached the surface (inactive landers and rovers; the active rovers
 * come live from `rovers.json`). Planetocentric latitude, east longitude in -180..180.
 * Source: NASA mission pages / "List of artificial objects on Mars" (Wikipedia), rounded to 0.01°.
 */
export const LANDERS: Lander[] = [
  { id: 'mars3', name: 'Mars 3', lat: -45.0, lon: -158.0, year: 1971, agency: 'USSR' },
  { id: 'viking1', name: 'Viking 1', lat: 22.27, lon: -47.95, year: 1976, agency: 'NASA' },
  { id: 'viking2', name: 'Viking 2', lat: 47.64, lon: 134.29, year: 1976, agency: 'NASA' },
  { id: 'pathfinder', name: 'Pathfinder', lat: 19.13, lon: -33.22, year: 1997, agency: 'NASA' },
  { id: 'beagle2', name: 'Beagle 2', lat: 11.53, lon: 90.43, year: 2003, agency: 'ESA/UK' },
  { id: 'spirit', name: 'Spirit', lat: -14.57, lon: 175.47, year: 2004, agency: 'NASA' },
  { id: 'opportunity', name: 'Opportunity', lat: -1.95, lon: -5.53, year: 2004, agency: 'NASA' },
  { id: 'phoenix', name: 'Phoenix', lat: 68.22, lon: -125.75, year: 2008, agency: 'NASA' },
  { id: 'insight', name: 'InSight', lat: 4.5, lon: 135.62, year: 2018, agency: 'NASA' },
  { id: 'zhurong', name: 'Zhurong', lat: 25.07, lon: 109.93, year: 2021, agency: 'CNSA' }
];
