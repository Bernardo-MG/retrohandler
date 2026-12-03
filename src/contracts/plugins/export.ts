import type { RegistryIdentity } from '../registry-identity';

export interface ExporterApi {
  listExporters(): Promise<RegistryIdentity[]>;
}
