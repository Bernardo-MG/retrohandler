import type { ProviderMetadata } from '../../../../contracts/plugins/metadata';
import type { LaunchBoxGame } from './launchbox-types';

/** LaunchBox separates genres and company lists with semicolons. Company punctuation is significant. */
function values(value: string): string[] {
  return [
    ...new Set(
      value
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean)
    )
  ];
}

const GENRE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'action-adventure': ['action', 'adventure'],
  'action-and-adventure': ['action', 'adventure'],
  'role-playing': ['rpg'],
  'role-playing-game': ['rpg'],
  'role-playing-games': ['rpg'],
  'role-playing-rpg': ['rpg'],
  'beat-em-up': ['beat-em-up'],
  'beat-them-up': ['beat-em-up'],
  board: ['board-game'],
  card: ['card-game'],
  platformer: ['platform'],
  'music-and-rhythm': ['music'],
  rhythm: ['music'],
  'first-person-shooter': ['shooter'],
  'third-person-shooter': ['shooter'],
  'shoot-em-up': ['shooter'],
  'real-time-strategy': ['strategy'],
  'turn-based-strategy': ['strategy'],
  sport: ['sports'],
  quiz: ['trivia']
};

/** Map provider labels to application codes; the application validates its controlled vocabulary. */
function genres(value: string): string[] {
  const codes = new Set<string>();
  for (const label of values(value)) {
    const key = label
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const mapped = Object.hasOwn(GENRE_ALIASES, key) ? GENRE_ALIASES[key] : [key];
    for (const code of mapped) {
      if (code) {
        codes.add(code);
      }
    }
  }
  return [...codes];
}

export function launchBoxMetadata(game: LaunchBoxGame): ProviderMetadata {
  return {
    title: game.title,
    description: game.description,
    released: game.released,
    developer: game.developer,
    publisher: game.publisher,
    genre: game.genre,
    providerSlug: null,
    genres: genres(game.genre),
    developers: values(game.developer),
    publishers: values(game.publisher)
  };
}
