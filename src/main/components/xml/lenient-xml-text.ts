const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
};

/** Decode lenient catalogue text without expanding custom entities. */
export function decodeLenientXmlText(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, decodeEntity)
    .trim();
}

function decodeEntity(_full: string, entity: string): string {
  if (Object.hasOwn(XML_ENTITIES, entity)) {
    return XML_ENTITIES[entity];
  }
  const hexadecimal = entity[1] === 'x';
  const codePoint = Number.parseInt(entity.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
  return isValidCodePoint(codePoint) ? String.fromCodePoint(codePoint) : '';
}

function isValidCodePoint(value: number): boolean {
  return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff);
}

export function readLenientXmlTag(xml: string, name: string): string {
  const match = new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`, 'i').exec(xml);
  return match ? decodeLenientXmlText(match[1]) : '';
}
