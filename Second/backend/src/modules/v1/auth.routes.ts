import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../../common/prisma.js';
import { ENV } from '../../config/env.js';
import { ApiError, authenticate, parse, requireAuthenticated } from './errors.js';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
}).strict();

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/auth/login', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const input = parse(loginSchema, request.body);
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      include: { hodOfDept: { select: { id: true } } },
    });
    if (!user || user.deletedAt || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const tokenId = randomUUID();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const accessToken = jwt.sign(
      { sub: user.id, jti: tokenId },
      ENV.JWT_SECRET,
      { expiresIn: '1h' },
    );
    return reply.status(200).send({
      accessToken,
      tokenType: 'Bearer',
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role === 'HOD' ? 'FACULTY' : user.role,
        departmentId: user.departmentId,
        isHod: user.hodOfDept !== null,
      },
    });
  });

  app.get('/auth/me', { preHandler: authenticate }, async (request) => {
    requireAuthenticated(request);
    return {
      user: {
        id: request.authUser.id,
        email: request.authUser.email,
        fullName: request.authUser.fullName,
        role: request.authUser.role,
        departmentId: request.authUser.departmentId,
        isHod: request.authUser.isHod,
      },
    };
  });

  app.post('/auth/logout', { preHandler: authenticate }, async (request) => {
    requireAuthenticated(request);
    await prisma.tokenRevocation.create({
      data: {
        tokenId: request.authTokenId,
        userId: request.authUser.id,
        expiresAt: request.authTokenExpiresAt,
      },
    });
    return { message: 'Logged out' };
  });
}
