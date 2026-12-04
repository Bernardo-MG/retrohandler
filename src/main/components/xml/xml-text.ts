const invalidXmlChars = /[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

export const hasInvalidXmlChars = (text: string): boolean => invalidXmlChars.test(text);

export const sanitizeXmlText = (text: string): string => text.replace(new RegExp(invalidXmlChars, 'gu'), '');
