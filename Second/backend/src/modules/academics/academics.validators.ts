import { z } from 'zod';

export const createDepartmentSchema = z.object({
  name: z.string().min(2, 'Department name must be at least 2 characters'),
  code: z.string().min(2, 'Department code must be at least 2 characters').toUpperCase(),
  hodId: z.string().uuid().optional().nullable(),
});

export const updateDepartmentSchema = z.object({
  name: z.string().min(2).optional(),
  code: z.string().min(2).toUpperCase().optional(),
  hodId: z.string().uuid().optional().nullable(),
});

export const createProgramSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).toUpperCase(),
  degreeLevel: z.enum(['UG', 'PG', 'DIPLOMA']),
  departmentId: z.string().uuid(),
});

export const createSemesterSchema = z.object({
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, 'Format must be YYYY-YYYY (e.g. 2025-2026)'),
  semesterNumber: z.number().int().min(1).max(8),
  term: z.enum(['ODD', 'EVEN']),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const createCourseSchema = z.object({
  code: z.string().min(2).toUpperCase(),
  title: z.string().min(3),
  departmentId: z.string().uuid(),
  programId: z.string().uuid(),
  semesterNumber: z.number().int().min(1).max(8),
  courseType: z.enum(['CORE', 'ELECTIVE', 'LAB']),
  lectureHours: z.number().int().min(0).default(3),
  tutorialHours: z.number().int().min(0).default(0),
  practicalHours: z.number().int().min(0).default(0),
  credits: z.number().int().min(1).default(3),
  totalTeachingHours: z.number().int().min(10).default(45),
});

export const updateCourseSchema = createCourseSchema.partial();

export const assignCourseSchema = z.object({
  courseId: z.string().uuid(),
  facultyId: z.string().uuid(),
  semesterId: z.string().uuid(),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/),
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type CreateProgramInput = z.infer<typeof createProgramSchema>;
export type CreateSemesterInput = z.infer<typeof createSemesterSchema>;
export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type AssignCourseInput = z.infer<typeof assignCourseSchema>;
