/** A content address is independent of the cache that stores the image. */
export const isImageId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{64}\.(jpg|png|webp)$/.test(id);
