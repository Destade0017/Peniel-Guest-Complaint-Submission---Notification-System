export class AppError extends Error {
  /**
   * @param {string} message Safe client-facing error message
   * @param {number} statusCode HTTP status code
   * @param {Record<string, string> | undefined} errors Optional field-level validation errors
   */
  constructor(message, statusCode = 500, errors = undefined) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
  }
}
