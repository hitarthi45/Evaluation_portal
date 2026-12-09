import { Response } from 'express';

export function sendSuccess<T>(res: Response, data: T, statusCode = 200, meta?: any) {
  return res.status(statusCode).json({
    success: true,
    data,
    meta,
  });
}

export function sendError(res: Response, message: string, statusCode = 400, details?: any) {
  return res.status(statusCode).json({
    success: false,
    error: {
      message,
      statusCode,
      details,
    },
  });
}
