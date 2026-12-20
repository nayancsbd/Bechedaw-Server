export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errors?: unknown;
  public readonly isOperational: boolean;

  constructor(statusCode: number, message: string, errors?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export const createHttpError = {
  badRequest: (message = "Bad request", errors?: unknown) =>
    new AppError(400, message, errors),
  unauthorized: (message = "Authentication required") =>
    new AppError(401, message),
  forbidden: (message = "You do not have permission to perform this action") =>
    new AppError(403, message),
  notFound: (message = "Resource not found") => new AppError(404, message),
  conflict: (message = "Resource already exists") => new AppError(409, message),
  unprocessable: (message = "Validation failed", errors?: unknown) =>
    new AppError(422, message, errors),
};
