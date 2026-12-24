export interface Completeness {
  status: CompletenessStatus;
  expected: number;
  matched: number;
  /** Null when absence cannot be established from the available evidence. */
  missing: number | null;
  extra: number | null;
  exact: boolean;
}

export const COMPLETENESS_STATUSES = ['unknown', 'complete', 'partial', 'missing'] as const;

export type CompletenessStatus = (typeof COMPLETENESS_STATUSES)[number];
