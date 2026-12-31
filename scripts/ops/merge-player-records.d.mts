import type { PoolClient } from 'pg';

export interface MergeMappingInput {
  sourceCode: string;
  targetCode: string;
  sourceNickname?: string;
  targetNickname?: string;
  row?: number;
}

export interface MergeOverrideInput {
  gameId?: string;
  gameIdPrefix?: string;
  sourceCode: string;
  targetCode: string;
}

export interface ParsedMergePlan {
  mappings: MergeMappingInput[];
  overrides: MergeOverrideInput[];
  sourceCodes: string[];
  targetCodes: string[];
  targetBySource: Map<string, string>;
  sourcesByTarget: Map<string, string[]>;
}

export function parseMergePlan(input: MergeMappingInput[] | { mappings: MergeMappingInput[]; overrides?: MergeOverrideInput[] }): ParsedMergePlan;
export function rewriteGameParticipantState(
  state: unknown,
  replacements: Map<string, string> | Record<string, string>,
  options?: { tombstoneIds?: Iterable<string> },
): { state: unknown; modified: boolean };
export function auditPlayerMerge(client: Pick<PoolClient, 'query'>, plan: ParsedMergePlan): Promise<any>;
export function applyPlayerMerge(
  client: Pick<PoolClient, 'query'>,
  plan: ParsedMergePlan,
  options?: { handleCollisions?: 'fail' | 'tombstone' },
): Promise<any>;
export function parseCliArgs(argv?: string[]): {
  planPath: string;
  apply: boolean;
  confirmBackup: boolean;
  handleCollisions: string;
};
export function main(argv?: string[]): Promise<void>;
