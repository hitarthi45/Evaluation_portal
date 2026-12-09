import { z } from 'zod';
import { ROLES } from '../../config/constants.js';

export const createUserSchema = z.object({
  email: z.string().email('Valid email required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  role: z.enum([ROLES.ADMIN, ROLES.FACULTY, ROLES.STUDENT]),
  departmentId: z.string().uuid().optional().nullable(),
});

export const updateUserSchema = z.object({
  fullName: z.string().min(2).optional(),
  role: z.enum([ROLES.ADMIN, ROLES.FACULTY, ROLES.STUDENT]).optional(),
  departmentId: z.string().uuid().optional().nullable(),
  password: z.string().min(6).optional(),
});

export const queryUsersSchema = z.object({
  search: z.string().optional(),
  role: z.enum([ROLES.ADMIN, ROLES.FACULTY, ROLES.STUDENT]).optional(),
  departmentId: z.string().optional(),
  page: z.string().optional().default('1'),
  limit: z.string().optional().default('10'),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
