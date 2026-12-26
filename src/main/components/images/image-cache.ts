import path from 'node:path';
import { readRegular } from '../filesystem/file-reader';
import { FileWriter } from '../filesystem/file-writer';
import { assertSafeDirectory, ensureSafeDirectory } from '../filesystem/paths';
import { temporaryImageName } from './image-cache-files';
import { createImageId } from './image-identifier';
import { isImageId } from '../../../domain/model/image-identity';
import { validateImage } from './image-validation';
import {
  ImageCacheMaintenance,
  type ImageCacheCleanup,
  type ImageCacheStatistics
} from './image-cache-maintenance';

interface CachedImage {
  body: Buffer;
  mime: string;
}

interface ImageCacheOptions {
  maxImageBytes: number;
  retentionMs: number;
  temporaryRetentionMs: number;
}

/** Content-addressed image cache with a configured retention policy. */
export class ImageCache {

  private readonly maintenance: ImageCacheMaintenance;
  public readonly maxImageBytes: number;
  public readonly root: string;

  constructor(root: string, options: ImageCacheOptions) {
    for (const limit of [options.maxImageBytes, options.retentionMs, options.temporaryRetentionMs]) {
      if (!Number.isSafeInteger(limit) || limit < 0) {
        throw new Error('Invalid image cache options.');
      }
    }
    this.root = path.resolve(root);
    this.maxImageBytes = options.maxImageBytes;
    this.maintenance = new ImageCacheMaintenance(
      this.root,
      options.retentionMs,
      options.temporaryRetentionMs
    );
  }

  // Public methods

  public cleanup(referenced: ReadonlySet<string>, now = Date.now()): ImageCacheCleanup {
    return this.maintenance.cleanup(referenced, now);
  }

  public inspect(referenced: ReadonlySet<string>, now = Date.now()): ImageCacheStatistics {
    return this.maintenance.inspect(referenced, now);
  }

  public async read(id: string): Promise<CachedImage> {
    const file = this.pathFor(id);
    await assertSafeDirectory(this.root);
    try {
      const body = await readRegular(file, this.maxImageBytes);
      if (body === null) {
        throw new Error('Image is absent.');
      }
      const { mime } = validateImage(body, this.maxImageBytes);
      if (createImageId(body) !== id) {
        throw new Error('Image identity changed.');
      }
      return { body, mime };
    } catch {
      throw new Error('Invalid cached image.');
    }
  }

  public async store(bytes: Buffer): Promise<string> {
    validateImage(bytes, this.maxImageBytes);
    const id = createImageId(bytes);
    await ensureSafeDirectory(this.root);
    await FileWriter.writeAtomic(this.pathFor(id), bytes, temporaryImageName());
    return id;
  }

  // Private methods

  private pathFor(id: string): string {
    if (!isImageId(id)) {
      throw new Error('Invalid image ID.');
    }
    return path.join(this.root, id);
  }

}
