import {
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch,
  type MetadataUpdateMode
} from '../../domain/services/metadata-update-data';
import type { RomMetadataDetails } from '../../contracts/metadata/rom-metadata';
import type { ProviderMetadata } from '../../contracts/plugins/metadata';
import type { RomMetadataEditor } from './metadata-editor-port';
import type { MetadataProvider } from '../plugins/capabilities';
import { isProviderRecordId } from './provider-record-id';
import { throwIfCancelled } from '../components/cancellation';
import { providerMetadataPatch } from './provider-metadata';

/** Retrieve provider values outside transactions and apply only requested, available fields. */
export class RomMetadataService {

  constructor(private readonly repository: RomMetadataEditor) {}

  // Public methods

  public async applyCandidate(
    romId: string,
    provider: MetadataProvider,
    candidateId: string,
    fields: readonly MetadataField[] = METADATA_FIELDS,
    mode: MetadataUpdateMode = 'replace',
    signal?: AbortSignal
  ): Promise<RomMetadataDetails> {
    const patch = await this.previewCandidate(romId, provider, candidateId, fields, signal);
    throwIfCancelled(signal);
    return this.repository.update(romId, patch, mode);
  }

  public async previewCandidate(
    romId: string,
    provider: MetadataProvider,
    candidateId: string,
    fields: readonly MetadataField[] = METADATA_FIELDS,
    signal?: AbortSignal
  ): Promise<MetadataPatch> {
    throwIfCancelled(signal);
    if (!isProviderRecordId(candidateId)) {
      throw new Error('Invalid metadata candidate.');
    }
    if (!this.repository.find(romId)) {
      throw new Error('ROM not found in the library.');
    }
    const candidate = await provider.getMetadata(candidateId);
    throwIfCancelled(signal);
    if (!candidate) {
      throw new Error('Metadata candidate was not found.');
    }
    return providerMetadataPatch(candidate, this.repository.referenceCatalogues(), fields);
  }

  public applyProvider(
    romId: string,
    candidate: ProviderMetadata,
    fields: readonly MetadataField[] = METADATA_FIELDS,
    mode: MetadataUpdateMode = 'replace'
  ): RomMetadataDetails {
    const patch = providerMetadataPatch(candidate, this.repository.referenceCatalogues(), fields);
    return this.repository.update(romId, patch, mode);
  }

}
