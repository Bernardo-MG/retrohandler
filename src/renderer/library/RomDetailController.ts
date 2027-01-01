import type { DesktopApi } from '../../contracts/desktop-api';
import type {
  RomMetadataDetails,
  ArtworkType,
  ArtworkCandidate,
  MetadataField,
  MetadataPatch
} from '../../contracts/metadata/rom-metadata';
import { ControllerState } from '../controllers/controller-state';
import { LibrarySelection, type RomDetailState } from './library-selection';

export class RomDetailController extends ControllerState<RomDetailState> {

  public get generation() {
    return this.revision;
  }

  private revision = 0;

  constructor(
    private readonly api: Pick<
      DesktopApi,
      | 'applyRomMetadata'
      | 'assignRomArtwork'
      | 'getRomEntryPoints'
      | 'getRomDisks'
      | 'getRomIdentification'
      | 'getRomValidations'
      | 'getRomMetadata'
      | 'listArtworkProviders'
      | 'listRomArtworks'
      | 'removeRomArtwork'
      | 'searchRomArtwork'
      | 'updateRomMetadata'
    >
  ) {
    super(LibrarySelection.emptyDetail());
  }

  // Lifecycle hooks

  public close() {
    this.revision++;
    this.update(LibrarySelection.emptyDetail());
  }

  // Event handlers

  public readonly changeMetadata = (patch: MetadataPatch) => {
    const { detail } = this.getSnapshot();
    if (detail) {
      this.setDetail({ ...detail, ...patch });
    }
  };

  public async removeArtwork(type: ArtworkType) {
    const { detail } = this.getSnapshot();
    if (detail) {
      await this.api.removeRomArtwork(detail.romId, type);
    }
  }

  public async save(patch?: MetadataPatch) {
    const { detail } = this.getSnapshot();
    if (detail) {
      await this.api.updateRomMetadata(detail.romId, {
        title: detail.title,
        version: detail.version,
        description: detail.description,
        releaseDate: detail.releaseDate,
        maxPlayers: detail.maxPlayers,
        genres: detail.genres,
        regions: detail.regions,
        languages: detail.languages,
        developers: detail.developers,
        publishers: detail.publishers,
        ...patch
      });
    }
  }

  public readonly setDetail = (value: RomMetadataDetails | null) => {
    if (value) {
      this.update(LibrarySelection.withMetadata(this.getSnapshot(), value));
    } else {
      this.close();
    }
  };

  // Public methods

  public afterRemoval(ids: readonly string[]) {
    const { detail } = this.getSnapshot();
    if (detail && ids.includes(detail.romId)) {
      this.close();
    }
  }

  public async applyMetadata(provider: string, candidate: string, fields: readonly MetadataField[]) {
    const { detail } = this.getSnapshot();
    if (detail) {
      await this.api.applyRomMetadata(provider, detail.romId, candidate, fields);
    }
  }

  public async assignArtwork(candidate: ArtworkCandidate) {
    const { detail, candidates } = this.getSnapshot();
    if (detail && candidates.some((c) => c.type === candidate.type && c.filename === candidate.filename)) {
      await this.api.assignRomArtwork(detail.romId, candidate.type, candidate.filename);
    }
  }

  public async findArtwork(type: ArtworkType, preferredProvider?: string) {
    const { detail } = this.getSnapshot();
    const revision = this.revision;
    if (detail) {
      const providers = await this.api.listArtworkProviders();
      const provider = preferredProvider
        ? providers.find((p) => p.id === preferredProvider && p.artworkTypes.includes(type))
        : providers.find((p) => p.artworkTypes.includes(type));
      if (!provider) {
        throw new Error('No provider supports this artwork type.');
      }
      const found = await this.api.searchRomArtwork(provider.id, {
        type,
        system: detail.systemId,
        query: detail.title
      });
      if (revision === this.revision) {
        this.update(LibrarySelection.withCandidates(this.getSnapshot(), detail, found));
      }
    }
  }

  public async open(id: string) {
    const revision = ++this.revision;
    const [metadata, entryPoints, disks, identification, validations, images] = await Promise.all([
      this.api.getRomMetadata(id),
      this.api.getRomEntryPoints(id),
      this.api.getRomDisks(id),
      this.api.getRomIdentification(id),
      this.api.getRomValidations(id),
      this.api.listRomArtworks(id)
    ]);
    if (revision !== this.revision) {
      return;
    }
    this.update({
      detail: metadata,
      entryPoints,
      disks,
      identity: identification,
      validations,
      artworks: images,
      candidates: []
    });
  }

}
