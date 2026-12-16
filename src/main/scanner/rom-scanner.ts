import type { ScanResult } from '../../shared';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../systems';
import { throwIfCancelled } from '../utils/cancellation';
import { DirectoryWalker, type DirectoryListing } from '../components/filesystem/directory-walker';
import { assertUnredirectedPath } from '../components/filesystem/paths';
import { DiscDescriptorReader } from '../rom/disc-descriptor-reader';
import { RomClassifier } from './rom-classifier';
import { ScanJob } from './scan-job';
import type { ScanOptions } from './scan-options';

const MAX_DEPTH = 15;

/** Read-only scanner. All mutable progress and results belong to a single scan job. */
export class RomScanner {
  constructor(
    private readonly catalogue: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly walker = new DirectoryWalker(MAX_DEPTH),
    private readonly descriptors = new DiscDescriptorReader(),
    private readonly classifier = new RomClassifier()
  ) {}

  public async scan(folder: string, systemId: string, options: ScanOptions = {}): Promise<ScanResult> {
    throwIfCancelled(options.signal, 'Scan cancelled.');
    const system = this.catalogue().get(systemId);
    if (!system) {
      throw new Error(`Unknown system: ${systemId}`);
    }
    const job = new ScanJob(await this.walker.resolveRoot(folder), system, options);
    job.checkCancellation();
    job.report(job.root);
    try {
      for await (const listing of this.walker.walk(job.root, {
        signal: job.signal,
        onWarning: job.warn.bind(job),
        onDirectoryFinished: job.report.bind(job)
      })) {
        await this.scanDirectory(listing, job);
      }
    } catch (error) {
      job.checkCancellation();
      throw error;
    }
    return job.finish();
  }

  private async scanDirectory(listing: DirectoryListing, job: ScanJob): Promise<void> {
    job.visitDirectory();
    const tracks = await this.collectTracks(listing.files, job);
    for (const filename of listing.files) {
      job.checkCancellation();
      await this.scanFile(filename, tracks, job);
    }
  }

  private async collectTracks(files: readonly string[], job: ScanJob): Promise<Set<string>> {
    const tracks = new Set<string>();
    for (const filename of files) {
      job.checkCancellation();
      if (this.descriptors.supports(filename) && this.classifier.accepts(filename, tracks, job.system)) {
        try {
          await assertUnredirectedPath(job.root, filename);
          const descriptorTracks = await this.descriptors.readTracks(filename);
          await assertUnredirectedPath(job.root, filename);
          for (const track of descriptorTracks) {
            tracks.add(track);
          }
        } catch (error) {
          job.checkCancellation();
          job.warn(filename, error);
        }
      }
    }
    return tracks;
  }

  private async scanFile(filename: string, tracks: ReadonlySet<string>, job: ScanJob): Promise<void> {
    const accepted = this.classifier.accepts(filename, tracks, job.system);
    if (accepted) {
      await this.collectGame(filename, job);
    }
    job.recordFile(filename, !accepted);
  }

  private async collectGame(filename: string, job: ScanJob): Promise<void> {
    let game;
    try {
      game = await this.classifier.classify(job.root, filename, job.system);
    } catch (error) {
      job.checkCancellation();
      job.warn(filename, error);
      return;
    }
    job.addGame(game);
  }
}
