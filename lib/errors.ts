/**
 * Typed API errors. Route handlers throw these; handlers convert them to
 * JSON responses with the right status code. Messages are safe to show to
 * the client (no internals, no secrets).
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (message: string, code = "bad_request") =>
  new ApiError(400, message, code);
export const unauthorized = (message = "Authentication required", code = "unauthorized") =>
  new ApiError(401, message, code);
export const forbidden = (message = "You do not have permission to do this", code = "forbidden") =>
  new ApiError(403, message, code);
export const notFound = (message = "Not found", code = "not_found") =>
  new ApiError(404, message, code);
export const conflict = (message: string, code = "conflict") =>
  new ApiError(409, message, code);
export const unprocessable = (message: string, code = "unprocessable") =>
  new ApiError(422, message, code);
/** The app is misconfigured (missing env / DB unreachable). Never a user error. */
export const unavailable = (message: string, code = "service_unavailable") =>
  new ApiError(503, message, code);
export const tooManyRequests = (message = "Too many requests, please try again later") =>
  new ApiError(429, message, "rate_limited");
