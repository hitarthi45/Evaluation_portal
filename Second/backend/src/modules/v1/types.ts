import type { FastifyRequest } from 'fastify';

export type UserRole = 'FACULTY' | 'ADMIN' | 'STUDENT';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  isHod: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthenticatedUser | null;
    authTokenId: string | null;
    authTokenExpiresAt: Date | null;
  }
}

export type AuthenticatedRequest = FastifyRequest & {
  authUser: AuthenticatedUser;
  authTokenId: string;
  authTokenExpiresAt: Date;
};
