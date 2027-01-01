import type { RomValidationData } from '../domain/model/rom-validation';

export const VALIDATION_STATUSES = ['not-validated', 'no-match', 'verified', 'ambiguous'] as const;
export type ValidationStatus = (typeof VALIDATION_STATUSES)[number];

export interface ValidationSummary {
  status: ValidationStatus;
  eligible: boolean;
  records: (RomValidationData & { datGameName: string | null })[];
}
