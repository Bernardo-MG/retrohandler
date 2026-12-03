import type { ExportPlan } from '../../../shared';
import type { FileOperation } from '../../components/file-operations/file-operation';

/** The strategy describes references and proposed writes; final sizes and actions come from operations. */
export type ExportDraft = {
  plan: Omit<ExportPlan, 'destination' | 'fingerprint'>;
  operations: FileOperation[];
};
