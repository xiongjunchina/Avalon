import type { PoolClient } from 'pg';
type Target = { expectedUserId: string; expectedPlayerCode: string };
export function auditLegacyAccount(client: Pick<PoolClient, 'query'>, input: Target): Promise<{ userId: string; playerCode: string; eligible: true }>;
export function recoverLegacyAccount(client: Pick<PoolClient, 'query'>, input: Target & { recoveryCode: string }): Promise<{ userId: string; playerCode: string; revokedSessions: number }>;
export function privateOutputPath(keyFile: string): string;
export function main(argv?: string[]): Promise<void>;
