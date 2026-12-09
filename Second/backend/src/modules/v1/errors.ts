import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { z, ZodError } from 'zod';
import jwt from 'jsonwebtoken';
import { prisma } from '../../common/prisma.js';
import { ENV } from '../../config/env.js';
import type { AuthenticatedRequest, UserRole } from './types.js';

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors?: Array<{ field: string; code: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ApiError(
      422,
      'VALIDATION_ERROR',
      'Request validation failed',
      result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        code: issue.code.toUpperCase(),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

export function errorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send({
        code: error.code,
        message: error.message,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      });
    }
    if (error instanceof ZodError) {
      return reply.status(422).send({
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        fieldErrors: error.issues.map((issue) => ({
          field: issue.path.join('.'),
          code: issue.code.toUpperCase(),
          message: issue.message,
        })),
      });
    }
    const statusCode = error && typeof error === 'object' ? Reflect.get(error, 'statusCode') as unknown : undefined;
    if (statusCode === 413) {
      return reply.status(413).send({ code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds the allowed size' });
    }
    const prismaCode = error && typeof error === 'object' ? Reflect.get(error, 'code') as unknown : undefined;
    if (prismaCode === 'P2002') {
      return reply.status(409).send({ code: 'DUPLICATE_RESOURCE', message: 'A resource with one of these unique values already exists' });
    }
    if (prismaCode === 'P2003' || prismaCode === 'P2014') {
      return reply.status(409).send({ code: 'RESOURCE_REFERENCED', message: 'This resource cannot be deleted or changed while other records reference it' });
    }
    if (prismaCode === 'P2025') {
      return reply.status(404).send({ code: 'NOT_FOUND', message: 'The requested record was not found' });
    }
    request.log.error({ err: error }, 'Unhandled API error');
    return reply.status(500).send({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
  });
}

interface TokenClaims {
  sub: string;
  jti: string;
  exp: number;
}

export const authenticate: preHandlerHookHandler = async (request, _reply) => {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'A bearer access token is required');
  }
  const token = header.slice(7);
  let claims: TokenClaims;
  try {
    claims = jwt.verify(token, ENV.JWT_SECRET) as TokenClaims;
  } catch {
    throw new ApiError(401, 'UNAUTHENTICATED', 'The access token is invalid or expired');
  }
  if (!claims.sub || !claims.jti || !claims.exp) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'The access token is invalid');
  }
  const revoked = await prisma.tokenRevocation.findUnique({ where: { tokenId: claims.jti } });
  if (revoked) throw new ApiError(401, 'UNAUTHENTICATED', 'The access token has been revoked');

  const user = await prisma.user.findUnique({
    where: { id: claims.sub },
    include: { hodOfDept: { select: { id: true } } },
  });
  if (!user || user.deletedAt) throw new ApiError(401, 'UNAUTHENTICATED', 'The user is no longer active');
  request.authUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: (user.role === 'HOD' ? 'FACULTY' : user.role) as UserRole,
    departmentId: user.departmentId,
    isHod: user.hodOfDept !== null,
  };
  request.authTokenId = claims.jti;
  request.authTokenExpiresAt = new Date(claims.exp * 1000);
};

export function requireRoles(...roles: UserRole[]): preHandlerHookHandler {
  return async (request) => {
    if (!request.authUser || !roles.includes(request.authUser.role)) {
      throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
  };
}

export const requireDepartmentHod: preHandlerHookHandler = async (request) => {
  if (!request.authUser || request.authUser.role !== 'FACULTY' || !request.authUser.isHod || !request.authUser.departmentId) {
    throw new ApiError(403, 'FORBIDDEN', 'Only the assigned department HOD can perform this action');
  }
};

export const requireHodOrAdmin: preHandlerHookHandler = async (request) => {
  if (!request.authUser || (request.authUser.role !== 'ADMIN'
    && (request.authUser.role !== 'FACULTY' || !request.authUser.isHod || !request.authUser.departmentId))) {
    throw new ApiError(403, 'FORBIDDEN', 'Only an administrator or assigned department HOD can perform this action');
  }
};

export function requireAuthenticated(request: FastifyRequest): asserts request is AuthenticatedRequest {
  if (!request.authUser || !request.authTokenId || !request.authTokenExpiresAt) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required');
  }
}
