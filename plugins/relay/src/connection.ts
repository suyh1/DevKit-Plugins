import type { ConnectionSummary } from 'devkit:v1/connections';

export type LanHost = ConnectionSummary & {
  user: string; port: number; auth: 'key' | 'password'; hasPassword: boolean;
  revision?: string; fingerprint?: string; jumpHostId?: string;
};
