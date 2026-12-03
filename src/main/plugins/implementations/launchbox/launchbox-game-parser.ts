import type { LaunchBoxGame } from '../../../contracts/persistence';
import { readLenientXmlTag } from '../../../components/xml/lenient-xml-text';

/** LaunchBox's exported Game nodes; no XML entity expansion or executable XML features. */
export class LaunchBoxGameParser {
  public parse(xml: string): LaunchBoxGame | null {
    const id = Number(readLenientXmlTag(xml, 'DatabaseID') || readLenientXmlTag(xml, 'ID'));
    const title = readLenientXmlTag(xml, 'Name') || readLenientXmlTag(xml, 'Title');
    const platform = readLenientXmlTag(xml, 'Platform');
    if (!Number.isSafeInteger(id) || id <= 0 || !title || !platform) {
      return null;
    }
    return {
      id,
      title: title.slice(0, 200),
      platform: platform.slice(0, 120),
      released: readLenientXmlTag(xml, 'ReleaseDate').slice(0, 10),
      description: (readLenientXmlTag(xml, 'Overview') || readLenientXmlTag(xml, 'Notes')).slice(0, 4000),
      developer: readLenientXmlTag(xml, 'Developer').slice(0, 200),
      publisher: readLenientXmlTag(xml, 'Publisher').slice(0, 200),
      genre: (readLenientXmlTag(xml, 'Genres') || readLenientXmlTag(xml, 'Genre')).slice(0, 200)
    };
  }
}
