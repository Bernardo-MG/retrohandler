export class UnsupportedJournalModeError extends Error {

  constructor() {
    super('Cannot open a WAL database as a standalone read-only connection.');
  }

}
