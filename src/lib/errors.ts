export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errors?: unknown;
  public readonly isOperational: boolean;

  constructor(statusCode: number, message: string, errors?: unknown) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const createHttpError = {
  badRequest: (message = "Bad request", errors?: unknown) =>
    new ApiError(400, message, errors),
  unauthorized: (message = "Authentication required") =>
    new ApiError(401, message),
  forbidden: (message = "You do not have permission to perform this action") =>
    new ApiError(403, message),
  notFound: (message = "Resource not found") => new ApiError(404, message),
  conflict: (message = "Resource already exists") => new ApiError(409, message),
  unprocessable: (message = "Validation failed", errors?: unknown) =>
    new ApiError(422, message, errors),
};
