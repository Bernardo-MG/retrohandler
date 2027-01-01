import type { RomValidationData } from '../domain/model/rom-validation';

export const VALIDATION_STATUSES = ['not-validated', 'no-match', 'verified', 'ambiguous'] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

/** Outcomes of one explicit matching run against a single catalogue. */
export interface DatMatchingResult {
  verified: number;
  ambiguous: number;
  noMatch: number;
  skipped: number;
  errors: number;
  firstError: string | null;
  cancelled: boolean;
}

export type DatMatchingProgress = Omit<DatMatchingResult, 'firstError' | 'cancelled'> & {
  total: number;
};

export interface ValidationSummary {
  status: ValidationStatus;
  eligible: boolean;
  records: (RomValidationData & { datGameName: string | null })[];
}
