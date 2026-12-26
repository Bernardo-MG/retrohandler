import { FileWriter } from './file-writer';
import type { FileDestination } from './file-destination';

type PlannedFile = {
  path: string;
  content: Buffer;
  previous: Buffer | null;
  maxBytes: number;
};

/** Stage a bounded set of files, then check every snapshot before writing. */
export class FileBatch {

  private readonly files: PlannedFile[] = [];
  private readonly writer = new FileWriter('retrohandler');
  private bytes = 0;

  public copied = 0;
  public readonly backups: string[] = [];

  constructor(
    private readonly destination: FileDestination,
    private readonly maxBytes: number
  ) {}

  // Public methods

  public async add(file: PlannedFile): Promise<void> {
    const { previous, content } = file;
    if (content.length > file.maxBytes) {
      throw new Error(`Generated file exceeds size limit: ${file.path}`);
    }
    const unchanged = previous !== null && previous.equals(content);
    const bytes = this.bytes + (previous?.length ?? 0) + (unchanged ? 0 : content.length);
    if (bytes > this.maxBytes) {
      throw new Error(
        `File batch exceeds the ${this.maxBytes / (1024 * 1024)} MiB memory limit: ${file.path}.`
      );
    }
    if (!unchanged) {
      await this.destination.validateWritable(file.path);
    }
    this.files.push({ ...file, content: unchanged ? previous : content });
    this.bytes = bytes;
  }

  public async write(): Promise<void> {
    for (const file of this.files) {
      const current = await this.destination.readFile(file.path, file.maxBytes);
      if (file.previous === null ? current !== null : !current?.equals(file.previous)) {
        throw new Error(`File changed before export: ${file.path}`);
      }
    }
    await this.destination.validateProtection();
    for (const file of this.files) {
      if (file.content !== file.previous) {
        await this.destination.validateProtection();
        const targetPath = await this.destination.ensureParentDirectory(file.path);
        await this.destination.validateProtection();
        if (file.previous === null) {
          await FileWriter.createExclusive(targetPath, file.content);
        } else {
          await this.writer.replaceWithBackup({
            targetPath,
            newContent: file.content,
            previousContent: file.previous,
            maxBytes: file.maxBytes,
            onBackup: (backup) => this.backups.push(this.destination.relativePathOf(backup))
          });
        }
        this.copied++;
      }
    }
  }

}
