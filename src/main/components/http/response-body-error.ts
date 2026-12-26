export class ResponseBodyError extends Error {

  constructor(readonly reason: 'too-large' | 'missing') {
    super(reason === 'too-large' ? 'Response exceeds size limit.' : 'Response body is missing.');
  }

}
