import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/app-error.js';
import { sendError } from '../utils/api-response.js';

export function errorHandler(
  err: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.details);
  }

  console.error('[Unhandled Error]:', err);
  return sendError(res, 'Internal server error', 500, process.env.NODE_ENV === 'development' ? err.message : undefined);
}
