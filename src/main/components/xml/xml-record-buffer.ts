/** Frame literal, non-nested XML records; this is not a general XML parser. */
export class XmlRecordBuffer {
  private readonly startTag: string;
  private readonly endTag: string;
  private buffer = '';
  private declarationTail = '';

  constructor(
    tag: string,
    private readonly maxRecordBytes: number
  ) {
    this.startTag = `<${tag}>`;
    this.endTag = `</${tag}>`;
  }

  public *consume(chunk: string): Generator<string> {
    this.rejectEntityDeclarations(chunk);
    this.buffer += chunk;
    for (;;) {
      const node = this.takeRecord();
      if (node === null) {
        return;
      }
      yield node;
    }
  }

  public assertComplete(): void {
    if (this.buffer.includes(this.startTag)) {
      throw new Error('Truncated XML record.');
    }
  }

  private rejectEntityDeclarations(chunk: string): void {
    const text = this.declarationTail + chunk;
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
      throw new Error('XML declarations with entities are not supported.');
    }
    this.declarationTail = text.slice(-10);
  }

  private takeRecord(): string | null {
    const start = this.buffer.indexOf(this.startTag);
    if (start < 0) {
      this.buffer = this.buffer.slice(-(this.startTag.length - 1));
      return null;
    }
    const end = this.buffer.indexOf(this.endTag, start);
    if (end < 0) {
      this.buffer = this.buffer.slice(start);
      this.assertRecordSize(this.buffer);
      return null;
    }
    const next = end + this.endTag.length;
    const node = this.buffer.slice(start, next);
    this.assertRecordSize(node);
    this.buffer = this.buffer.slice(next);
    return node;
  }

  private assertRecordSize(node: string): void {
    if (Buffer.byteLength(node, 'utf8') > this.maxRecordBytes) {
      throw new Error('Oversized XML record.');
    }
  }
}
