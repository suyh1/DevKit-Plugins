import type { RadarScan } from './src/matrix';
export const metricLabels: readonly (readonly [string, string])[];
export function buildDriftMatrix(hosts: RadarScan['hosts'], referenceId: string): RadarScan['matrix'];
