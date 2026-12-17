export default class AppError extends Error {
  /** `code`, when given, is the answer's `error`: a fixed word the app can act on. */
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}
