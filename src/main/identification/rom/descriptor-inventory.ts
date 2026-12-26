import type { DescriptorInventory } from '../../../domain/services/descriptor-inventory';
import path from 'node:path';
import { assertUnredirectedPath } from '../../components/filesystem/paths';
import { RegularFileIdentity } from '../../components/filesystem/regular-file-identity';
import type { FileObservation } from './inspection-observation';
import { DiscDescriptorReader } from '../../rom/disc-descriptor-reader';
import { throwIfCancelled } from '../../components/cancellation';

/** A scan warning or changed descriptor must not become a complete logical release by omission. */
export class DescriptorInventoryReader {

  constructor(private readonly reader = new DiscDescriptorReader()) {}

  // Public methods

  public async read(files: readonly FileObservation[], signal?: AbortSignal): Promise<DescriptorInventory> {
    const inventory = new Map(
      files.map(({ file }) => [this.key(path.resolve(file.path, file.relativePath, file.filename)), file.id])
    );
    const graph = new Map<number, Set<number>>();
    let known = true;
    let playlist = false;
    for (const { file, availability } of files) {
      const descriptor = path.resolve(file.path, file.relativePath, file.filename);
      if (this.reader.supports(descriptor) || this.reader.isPlaylist(descriptor)) {
        throwIfCancelled(signal);
        playlist ||= this.reader.isPlaylist(descriptor);
        if (availability !== 'available') {
          known = false;
        } else {
          try {
            await assertUnredirectedPath(file.path, descriptor);
            const identity = await RegularFileIdentity.observe(descriptor);
            const references = await this.reader.readReferences(descriptor);
            await identity.assertUnchanged();
            await assertUnredirectedPath(file.path, descriptor);
            throwIfCancelled(signal);
            const dependencies = new Set<number>();
            known &&=
              references.size > 0 &&
              identity.stats.size === file.bytes &&
              identity.stats.mtimeMs === file.modifiedAt;
            for (const name of references) {
              const target = this.reader.resolveReference(file.path, descriptor, name);
              const dependency = inventory.get(this.key(target));
              if (dependency === undefined) {
                known = false;
              } else {
                dependencies.add(dependency);
              }
            }
            graph.set(file.id, dependencies);
          } catch {
            throwIfCancelled(signal);
            known = false;
          }
        }
      }
    }
    return { known: known && !this.hasCycle(graph), playlist };
  }

  // Private methods

  private hasCycle(graph: ReadonlyMap<number, ReadonlySet<number>>): boolean {
    const incoming = new Map([...graph.keys()].map((id) => [id, 0]));
    for (const dependencies of graph.values()) {
      for (const dependency of dependencies) {
        const count = incoming.get(dependency);
        if (count !== undefined) {
          incoming.set(dependency, count + 1);
        }
      }
    }
    const queue = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
    for (let index = 0; index < queue.length; index++) {
      for (const dependency of graph.get(queue[index]) ?? []) {
        const count = incoming.get(dependency);
        if (count !== undefined) {
          incoming.set(dependency, count - 1);
          if (count === 1) {
            queue.push(dependency);
          }
        }
      }
    }
    return queue.length !== graph.size;
  }

  private key(filename: string): string {
    return process.platform === 'win32' ? filename.toLowerCase() : filename;
  }

}
