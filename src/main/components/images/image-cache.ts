import { open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { readRegular } from '../filesystem/file-reader';
import { assertSafeDirectory, ensureSafeDirectory } from '../filesystem/paths';
import { temporaryImageName } from './image-cache-files';
import { createImageId, isImageId } from './image-identifier';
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
  public readonly root: string;
  public readonly maxImageBytes: number;
  private readonly maintenance: ImageCacheMaintenance;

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

  private pathFor(id: string): string {
    if (!isImageId(id)) {
      throw new Error('Invalid image ID.');
    }
    return path.join(this.root, id);
  }

  public async store(bytes: Buffer): Promise<string> {
    validateImage(bytes, this.maxImageBytes);
    const id = createImageId(bytes);
    await ensureSafeDirectory(this.root);
    const temp = path.join(this.root, temporaryImageName());
    // Only remove a temporary file after this call successfully creates it.
    const handle = await open(temp, 'wx');
    try {
      try {
        await handle.writeFile(bytes);
      } finally {
        await handle.close();
      }
      await assertSafeDirectory(this.root);
      await rename(temp, this.pathFor(id));
    } finally {
      await rm(temp, { force: true });
    }
    return id;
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

  public inspect(referenced: ReadonlySet<string>, now = Date.now()): ImageCacheStatistics {
    return this.maintenance.inspect(referenced, now);
  }

  public cleanup(referenced: ReadonlySet<string>, now = Date.now()): ImageCacheCleanup {
    return this.maintenance.cleanup(referenced, now);
  }
}
