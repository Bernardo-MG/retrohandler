export class ImageValidationError extends Error {

  constructor(readonly reason: 'too-large' | 'unsupported-format') {
    super(reason === 'too-large' ? 'Image exceeds size limit.' : 'Image is not a supported image.');
  }

}
