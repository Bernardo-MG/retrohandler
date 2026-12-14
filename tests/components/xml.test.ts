import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasInvalidXmlChars, sanitizeXmlText } from '../../src/main/components/xml/xml-text';

test('XML character policy removes invalid characters without altering valid text', () => {
  assert.equal(sanitizeXmlText('A & < > " \' \u0000 😀'), 'A & < > " \'  😀');
  assert.equal(hasInvalidXmlChars('\ud800'), true);
  assert.equal(hasInvalidXmlChars('😀'), false);
  assert.equal(hasInvalidXmlChars('\u0000'), true);
});
