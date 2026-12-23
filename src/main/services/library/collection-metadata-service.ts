import {
  METADATA_FIELDS,
  type CollectionMetadata,
  type MetadataField,
  type MetadataUpdateMode
} from '../../../contracts/collection-metadata';
import type { ProviderMetadata } from '../../../contracts/plugins/metadata';
import type { CollectionMetadataRepository } from '../../contracts/collection-metadata';
import type { MetadataProvider } from '../../plugins/capabilities';
import { isProviderRecordId } from '../../components/validation/provider-record-id';
import { throwIfCancelled } from '../../utils/cancellation';
import { providerMetadataPatch } from './provider-metadata';

/** Retrieve provider values outside transactions and apply only requested, available fields. */
export class CollectionMetadataService {
  constructor(private readonly repository: CollectionMetadataRepository) {}

  public async applyCandidate(
    romId: string,
    provider: MetadataProvider,
    candidateId: string,
    fields: readonly MetadataField[] = METADATA_FIELDS,
    mode: MetadataUpdateMode = 'replace',
    signal?: AbortSignal
  ): Promise<CollectionMetadata> {
    throwIfCancelled(signal);
    if (!isProviderRecordId(candidateId)) {
      throw new Error('Invalid metadata candidate.');
    }
    if (!this.repository.find(romId)) {
      throw new Error('ROM not found in the collection.');
    }
    const candidate = await provider.getMetadata(candidateId);
    throwIfCancelled(signal);
    if (!candidate) {
      throw new Error('Metadata candidate was not found.');
    }
    return this.applyProvider(romId, candidate, fields, mode);
  }

  public applyProvider(
    romId: string,
    candidate: ProviderMetadata,
    fields: readonly MetadataField[] = METADATA_FIELDS,
    mode: MetadataUpdateMode = 'replace'
  ): CollectionMetadata {
    const patch = providerMetadataPatch(candidate, this.repository.referenceCatalogues(), fields);
    return this.repository.update(romId, patch, mode);
  }
}
