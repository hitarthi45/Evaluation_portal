import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { ApiError } from './errors.js';
import type { AuthenticatedRequest } from './types.js';

export const idSchema = z.string().uuid();
export const roleSchema = z.enum(['FACULTY', 'ADMIN', 'STUDENT']);
export const statusSchema = z.enum([
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'RETURNED_FOR_CORRECTION',
]);

const teachingMethod = z.enum([
  'LECTURE',
  'DISCUSSION',
  'DEMONSTRATION',
  'PRACTICAL',
  'GROUP_WORK',
  'PROJECT_BASED',
  'FLIPPED_CLASSROOM',
  'CASE_STUDY',
  'OTHER',
]);
const bloomLevel = z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']);
export const STANDARD_ASSESSMENT_TOTAL = 100;

export function normalizeAssessmentMarks(assessments: ReadonlyArray<{ maxMarks: number }>): number[] {
  if (!assessments.length) return [];
  const total = assessments.reduce((sum, assessment) => sum + assessment.maxMarks, 0);
  if (!Number.isFinite(total) || total <= 0) return assessments.map(() => 0);
  if (Math.abs(total - STANDARD_ASSESSMENT_TOTAL) < 1e-9) {
    return assessments.map((assessment) => assessment.maxMarks);
  }

  const totalCents = STANDARD_ASSESSMENT_TOTAL * 100;
  const portions = assessments.map(({ maxMarks }, index) => {
    const exactCents = (maxMarks / total) * totalCents;
    const cents = Math.floor(exactCents);
    return { index, cents, remainder: exactCents - cents };
  });
  let remainingCents = totalCents - portions.reduce((sum, portion) => sum + portion.cents, 0);
  const remainderOrder = [...portions].sort((left, right) => {
    const difference = right.remainder - left.remainder;
    return Math.abs(difference) < 1e-9 ? left.index - right.index : difference;
  });
  for (let index = 0; remainingCents > 0; index += 1, remainingCents -= 1) {
    remainderOrder[index % remainderOrder.length].cents += 1;
  }
  return portions.map((portion) => portion.cents / 100);
}

export const contentSchema = z.object({
  courseObjective: z.string().trim().max(10000).optional(),
  theoryContactHours: z.number().min(0).optional(),
  practicalContactHours: z.number().min(0).optional(),
  teachingMethodologies: z.array(z.object({
    id: idSchema.optional(),
    methodology: z.string().trim().min(1).max(300),
    description: z.string().trim().min(1).max(5000),
  })).optional(),
  courseOutcomes: z.array(z.object({
    id: idSchema.optional(),
    code: z.string().trim().min(1).max(20),
    description: z.string().trim().min(1).max(2000),
    bloomLevel: bloomLevel.nullable().optional(),
  })).optional(),
  units: z.array(z.object({
    id: idSchema.optional(),
    unitNumber: z.number().int().min(1),
    title: z.string().trim().min(1).max(300),
    startWeek: z.number().int().min(1),
    endWeek: z.number().int().min(1),
    topics: z.array(z.object({
      id: idSchema.optional(),
      name: z.string().trim().min(1).max(300),
      hours: z.number().positive(),
      method: teachingMethod,
      courseOutcomeIds: z.array(idSchema),
    })),
  })).optional(),
  assessments: z.array(z.object({
    id: idSchema.optional(),
    title: z.string().trim().min(1).max(300),
    componentType: z.string().trim().min(1).max(100),
    classification: z.enum(['E', 'I', 'P']).optional(),
    maxMarks: z.number().finite().positive(),
    normalizedMarks: z.number().finite().nonnegative().optional(),
    unitIds: z.array(idSchema),
    courseOutcomeIds: z.array(idSchema).default([]),
    subcomponents: z.array(z.object({
      id: idSchema.optional(),
      title: z.string().trim().min(1).max(300),
      description: z.string().trim().min(1).max(5000),
      marks: z.number().finite().nonnegative(),
    })).optional(),
  })).superRefine((assessments, context) => {
    const total = assessments.reduce((sum, assessment) => sum + assessment.maxMarks, 0);
    if (!Number.isFinite(total)) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'Total original assessment marks must be finite' });
    }
    assessments.forEach((assessment, index) => {
      const subcomponentTotal = (assessment.subcomponents ?? []).reduce((sum, subcomponent) => sum + subcomponent.marks, 0);
      if (!Number.isFinite(subcomponentTotal)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Assessment subcomponent marks must total a finite number',
          path: [index, 'subcomponents'],
        });
      } else if (assessment.subcomponents?.length && subcomponentTotal <= 0) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Assessment subcomponents must have a total greater than zero',
          path: [index, 'subcomponents'],
        });
      }
    });
  }).optional(),
  practicalExperiments: z.array(z.object({
    id: idSchema.optional(),
    experimentNumber: z.number().int().min(1),
    title: z.string().trim().min(1).max(300),
    description: z.string().trim().min(1).max(5000),
    contactHours: z.number().positive(),
    courseOutcomeIds: z.array(idSchema).default([]),
  })).optional(),
  bloomDistribution: z.array(z.object({
    level: bloomLevel,
    percentage: z.number().int().min(0).max(100),
  })).optional(),
  learningResources: z.array(z.object({
    id: idSchema.optional(),
    resourceType: z.enum(['TEXTBOOK', 'REFERENCE', 'SUPPLEMENTARY']),
    title: z.string().trim().min(1).max(500),
    authors: z.string().trim().max(500).optional(),
    publisher: z.string().trim().max(300).optional(),
    url: z.string().url().max(2048).optional(),
  })).optional(),
  coPoMappings: z.array(z.object({
    courseOutcomeId: idSchema,
    programOutcomeId: idSchema,
    correlation: z.number().int().min(0).max(3),
    source: z.string().trim().min(1).max(40).optional(),
  })).optional(),
  references: z.array(z.string().trim().min(1).max(2000)).optional(),
  notesToHod: z.string().max(10000).optional(),
}).strict();

export type SchemeContentInput = z.infer<typeof contentSchema>;

const includeScheme = {
  faculty: true,
  course: { include: { department: { include: { hod: true } }, program: true } },
  semester: true,
  approvedBy: true,
  assignment: true,
  courseOutcomes: { orderBy: { orderIndex: 'asc' as const } },
  units: {
    orderBy: { unitNumber: 'asc' as const },
    include: {
      topics: {
        orderBy: { orderIndex: 'asc' as const },
        include: { courseOutcomeLinks: { include: { courseOutcome: true } } },
      },
    },
  },
  teachingMethodologies: { orderBy: { orderIndex: 'asc' as const } },
  assessmentPlan: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      courseOutcomeLinks: { include: { courseOutcome: true } },
      subcomponents: { orderBy: { createdAt: 'asc' as const } },
    },
  },
  practicalExperiments: {
    orderBy: { orderIndex: 'asc' as const },
    include: { courseOutcomeLinks: { include: { courseOutcome: true } } },
  },
  bloomDistribution: true,
  learningResources: { orderBy: { orderIndex: 'asc' as const } },
  coPoMappings: { include: { courseOutcome: true, programOutcome: true } },
  attachment: true,
  signatures: { include: { signer: true }, orderBy: { signedAt: 'asc' as const } },
};

function inScopeWhere(request: AuthenticatedRequest, id: string): Prisma.TeachingSchemeWhereInput {
  const where: Prisma.TeachingSchemeWhereInput = { id, deletedAt: null };
  if (request.authUser.role === 'FACULTY' && !request.authUser.isHod) where.facultyId = request.authUser.id;
  if (request.authUser.role === 'FACULTY' && request.authUser.isHod) {
    if (!request.authUser.departmentId) return { id, deletedAt: null, courseId: '__no_department__' };
    where.course = { departmentId: request.authUser.departmentId };
  }
  return where;
}

export async function getScopedScheme(request: AuthenticatedRequest, id: string) {
  const where: Prisma.TeachingSchemeWhereInput = inScopeWhere(request, id);
  if (request.authUser.role === 'STUDENT') where.status = 'APPROVED';
  const scheme = await prisma.teachingScheme.findFirst({
    where,
    include: includeScheme,
  });
  if (!scheme) throw new ApiError(404, 'NOT_FOUND', 'Scheme not found');
  if (request.authUser.role === 'STUDENT') {
    const enrollment = await prisma.studentCourseEnrollment.findUnique({
      where: {
        studentId_courseId_semesterId_academicYear: {
          studentId: request.authUser.id,
          courseId: scheme.courseId,
          semesterId: scheme.semesterId,
          academicYear: scheme.academicYear,
        },
      },
      select: { id: true },
    });
    if (!enrollment) throw new ApiError(404, 'NOT_FOUND', 'Scheme not found');
  }
  return scheme;
}

export function schemeContent(scheme: Awaited<ReturnType<typeof getScopedScheme>>) {
  const normalizedAssessmentMarks = normalizeAssessmentMarks(scheme.assessmentPlan);
  return {
    courseObjective: scheme.courseObjective ?? '',
    theoryContactHours: scheme.theoryContactHours,
    practicalContactHours: scheme.practicalContactHours,
    teachingMethodologies: (scheme.teachingMethodologies ?? []).map(({ id, methodology, description }) => ({
      id,
      methodology,
      description,
    })),
    courseOutcomes: scheme.courseOutcomes.map(({ id, code, description, bloomLevel }) => ({ id, code, description, bloomLevel })),
    units: scheme.units.map((unit) => ({
      id: unit.id,
      unitNumber: unit.unitNumber,
      title: unit.title,
      startWeek: unit.plannedStartWeek,
      endWeek: unit.plannedEndWeek,
      topics: unit.topics.map((topic) => ({
        id: topic.id,
        name: topic.title,
        hours: topic.plannedHours,
        method: topic.teachingMethod,
        courseOutcomeIds: topic.courseOutcomeLinks.map((link) => link.courseOutcomeId),
      })),
    })),
    assessments: scheme.assessmentPlan.map((assessment, index) => ({
      id: assessment.id,
      title: assessment.title,
      componentType: assessment.componentType,
      classification: assessment.classification ?? undefined,
      maxMarks: assessment.maxMarks,
      normalizedMarks: assessment.normalizedMarks ?? normalizedAssessmentMarks[index] ?? 0,
      unitIds: parseStringArray(assessment.coveredUnits),
      courseOutcomeIds: assessment.courseOutcomeLinks.map((link) => link.courseOutcomeId),
      subcomponents: (assessment.subcomponents ?? []).map(({ id, title, description, marks }) => ({
        id,
        title,
        description,
        marks,
      })),
    })),
    practicalExperiments: scheme.practicalExperiments.map((experiment) => ({
      id: experiment.id,
      experimentNumber: experiment.experimentNumber,
      title: experiment.title,
      description: experiment.description,
      contactHours: experiment.contactHours,
      courseOutcomeIds: experiment.courseOutcomeLinks.map((link) => link.courseOutcomeId),
    })),
    bloomDistribution: scheme.bloomDistribution.map(({ level, percentage }) => ({ level, percentage })),
    learningResources: scheme.learningResources.map(({ id, resourceType, title, authors, publisher, url }) => ({
      id, resourceType, title, authors: authors ?? '', publisher: publisher ?? '', url: url ?? '',
    })),
    coPoMappings: scheme.coPoMappings.map(({ courseOutcomeId, programOutcomeId, correlation, source, courseOutcome, programOutcome }) => ({
      courseOutcomeId,
      courseOutcomeCode: courseOutcome.code,
      programOutcomeId,
      programOutcomeCode: programOutcome.code,
      correlation,
      source,
    })),
    references: parseStringArray(scheme.referenceBooks),
    notesToHod: scheme.notesToHod ?? '',
  };
}

function parseStringArray(source: string): string[] {
  const parsed: unknown = JSON.parse(source);
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
    throw new Error('Stored scheme data is invalid');
  }
  return parsed;
}

export function presentScheme(scheme: Awaited<ReturnType<typeof getScopedScheme>>) {
  const content = schemeContent(scheme);
  return {
    id: scheme.id,
    assignmentId: scheme.assignmentId,
    faculty: {
      id: scheme.faculty.id,
      email: scheme.faculty.email,
      fullName: scheme.faculty.fullName,
      role: scheme.faculty.role,
      departmentId: scheme.faculty.departmentId,
    },
    departmentId: scheme.course.departmentId,
    course: {
      id: scheme.course.id,
      code: scheme.course.code,
      title: scheme.course.title,
      department: {
        id: scheme.course.department.id,
        code: scheme.course.department.code,
        name: scheme.course.department.name,
      },
      programId: scheme.course.programId,
      program: scheme.course.program.name,
      academicYear: scheme.assignment?.academicYear ?? scheme.academicYear,
      semester: scheme.semester.semesterNumber,
      credits: scheme.credits,
      lectureHours: scheme.lectureHours,
      tutorialHours: scheme.tutorialHours,
      practicalHours: scheme.practicalHours,
      plannedHours: scheme.totalPlannedHours,
      totalAssessmentMarks: scheme.totalAssessmentMarks,
      weekCount: scheme.course.weekCount,
      prerequisites: scheme.course.prerequisites ?? '',
      theoryContactHours: scheme.theoryContactHours,
      practicalContactHours: scheme.practicalContactHours,
    },
    ...content,
    status: scheme.status,
    currentVersion: scheme.currentVersion,
    isLocked: scheme.isLocked,
    attachment: scheme.attachment ? {
      id: scheme.attachment.id,
      originalName: scheme.attachment.originalName,
      mediaType: scheme.attachment.mediaType,
      sizeBytes: scheme.attachment.sizeBytes,
      createdAt: scheme.attachment.createdAt,
    } : null,
    signatures: scheme.signatures.map((signature) => ({
      role: signature.role,
      signerName: signature.signer.fullName,
      signedAt: signature.signedAt,
    })),
    approvedAt: scheme.approvedAt,
    approvedBy: scheme.approvedBy ? {
      id: scheme.approvedBy.id,
      email: scheme.approvedBy.email,
      fullName: scheme.approvedBy.fullName,
      role: scheme.approvedBy.role,
      departmentId: scheme.approvedBy.departmentId,
    } : null,
    createdAt: scheme.createdAt,
    updatedAt: scheme.updatedAt,
  };
}

export async function ensureEditable(scheme: Awaited<ReturnType<typeof getScopedScheme>>) {
  if (scheme.isLocked || scheme.status === 'APPROVED') {
    throw new ApiError(409, 'SCHEME_LOCKED', 'Approved schemes cannot be modified');
  }
  if (scheme.status !== 'DRAFT' && scheme.status !== 'RETURNED_FOR_CORRECTION') {
    throw new ApiError(409, 'INVALID_STATUS_TRANSITION', `Scheme in ${scheme.status} cannot be edited`);
  }
}

export async function replaceSchemeContent(
  tx: Prisma.TransactionClient,
  schemeId: string,
  input: SchemeContentInput,
) {
  if (input.courseOutcomes !== undefined) {
    await tx.courseOutcome.deleteMany({ where: { teachingSchemeId: schemeId } });
    for (const [index, outcome] of input.courseOutcomes.entries()) {
      await tx.courseOutcome.create({
        data: {
          id: outcome.id ?? randomUUID(),
          teachingSchemeId: schemeId,
          code: outcome.code,
          description: outcome.description,
          bloomLevel: outcome.bloomLevel,
          orderIndex: index + 1,
        },
      });
    }
  }
  if (input.units !== undefined) {
    await tx.schemeUnit.deleteMany({ where: { teachingSchemeId: schemeId } });
    for (const [index, unit] of input.units.entries()) {
      await tx.schemeUnit.create({
        data: {
          id: unit.id ?? randomUUID(),
          teachingSchemeId: schemeId,
          unitNumber: unit.unitNumber,
          title: unit.title,
          plannedStartWeek: unit.startWeek,
          plannedEndWeek: unit.endWeek,
          topics: {
            create: unit.topics.map((topic, topicIndex) => ({
              id: topic.id ?? randomUUID(),
              title: topic.name,
              plannedHours: topic.hours,
              teachingMethod: topic.method,
              orderIndex: topicIndex + 1,
              courseOutcomeLinks: {
                create: topic.courseOutcomeIds.map((courseOutcomeId) => ({ courseOutcomeId })),
              },
            })),
          },
        },
      });
      void index;
    }
  }
  if (input.teachingMethodologies !== undefined) {
    await tx.teachingMethodology.deleteMany({ where: { teachingSchemeId: schemeId } });
    await tx.teachingMethodology.createMany({
      data: input.teachingMethodologies.map((item, index) => ({
        id: item.id ?? randomUUID(),
        teachingSchemeId: schemeId,
        methodology: item.methodology,
        description: item.description,
        orderIndex: index + 1,
      })),
    });
  }
  if (input.assessments !== undefined) {
    await tx.assessmentComponent.deleteMany({ where: { teachingSchemeId: schemeId } });
    const assessmentsWithTotals = input.assessments.map((assessment) => ({
      ...assessment,
      maxMarks: assessment.subcomponents?.length
        ? assessment.subcomponents.reduce((sum, subcomponent) => sum + subcomponent.marks, 0)
        : assessment.maxMarks,
    }));
    const normalizedMarks = normalizeAssessmentMarks(assessmentsWithTotals);
    for (const [index, assessment] of assessmentsWithTotals.entries()) {
      await tx.assessmentComponent.create({
        data: {
          id: assessment.id ?? randomUUID(),
          teachingSchemeId: schemeId,
          componentType: assessment.componentType,
          title: assessment.title,
          classification: assessment.classification,
          maxMarks: assessment.maxMarks,
          normalizedMarks: normalizedMarks[index],
          coveredUnits: JSON.stringify(assessment.unitIds),
          subcomponents: {
            create: (assessment.subcomponents ?? []).map((subcomponent) => ({
              id: subcomponent.id ?? randomUUID(),
              title: subcomponent.title,
              description: subcomponent.description,
              marks: subcomponent.marks,
            })),
          },
          courseOutcomeLinks: {
            create: assessment.courseOutcomeIds.map((courseOutcomeId) => ({ courseOutcomeId })),
          },
        },
      });
      void index;
    }
  }
  if (input.practicalExperiments !== undefined) {
    await tx.practicalExperiment.deleteMany({ where: { teachingSchemeId: schemeId } });
    for (const [index, experiment] of input.practicalExperiments.entries()) {
      await tx.practicalExperiment.create({
        data: {
          id: experiment.id ?? randomUUID(),
          teachingSchemeId: schemeId,
          experimentNumber: experiment.experimentNumber,
          title: experiment.title,
          description: experiment.description,
          contactHours: experiment.contactHours,
          orderIndex: index + 1,
          courseOutcomeLinks: {
            create: experiment.courseOutcomeIds.map((courseOutcomeId) => ({ courseOutcomeId })),
          },
        },
      });
    }
  }
  if (input.bloomDistribution !== undefined) {
    await tx.bloomDistribution.deleteMany({ where: { teachingSchemeId: schemeId } });
    await tx.bloomDistribution.createMany({
      data: input.bloomDistribution.map((item) => ({ teachingSchemeId: schemeId, ...item })),
    });
  }
  if (input.learningResources !== undefined) {
    await tx.learningResource.deleteMany({ where: { teachingSchemeId: schemeId } });
    await tx.learningResource.createMany({
      data: input.learningResources.map((resource, index) => ({
        teachingSchemeId: schemeId,
        resourceType: resource.resourceType,
        title: resource.title,
        authors: resource.authors,
        publisher: resource.publisher,
        url: resource.url,
        orderIndex: index + 1,
      })),
    });
  }
  if (input.coPoMappings !== undefined) {
    await tx.schemeCoPoMapping.deleteMany({ where: { teachingSchemeId: schemeId } });
    await tx.schemeCoPoMapping.createMany({
      data: input.coPoMappings.map((mapping) => ({
        teachingSchemeId: schemeId,
        ...mapping,
        source: mapping.source ?? 'FACULTY',
      })),
    });
  }
  const flatData: Prisma.TeachingSchemeUpdateInput = {};
  if (input.courseObjective !== undefined) flatData.courseObjective = input.courseObjective;
  if (input.theoryContactHours !== undefined) flatData.theoryContactHours = input.theoryContactHours;
  if (input.practicalContactHours !== undefined) flatData.practicalContactHours = input.practicalContactHours;
  if (input.references !== undefined) flatData.referenceBooks = JSON.stringify(input.references);
  if (input.notesToHod !== undefined) flatData.notesToHod = input.notesToHod;
  if (Object.keys(flatData).length) await tx.teachingScheme.update({ where: { id: schemeId }, data: flatData });
}

export async function validateScheme(scheme: Awaited<ReturnType<typeof getScopedScheme>>) {
  const content = schemeContent(scheme);
  const assessmentMarks = content.assessments.reduce((sum, assessment) => sum + assessment.normalizedMarks, 0);
  const assessedOutcomeIds = new Set(content.assessments.flatMap((assessment) => assessment.courseOutcomeIds));
  const results = [
    {
      code: 'MARKS_MISMATCH',
      severity: 'BLOCKING',
      passed: Math.abs(assessmentMarks - STANDARD_ASSESSMENT_TOTAL) <= 0.000001,
      message: `Normalized assessment marks total ${assessmentMarks} must equal ${STANDARD_ASSESSMENT_TOTAL}`,
      fieldPath: 'assessments',
    },
    ...content.courseOutcomes.map((outcome) => ({
      code: 'COURSE_OUTCOME_NOT_COVERED',
      severity: 'WARNING',
      passed: outcome.id !== undefined && assessedOutcomeIds.has(outcome.id),
      message: `${outcome.code} is not linked to any assessment component`,
      fieldPath: `courseOutcomes.${outcome.code}`,
    })),
  ];
  return {
    isValid: results.every((rule) => rule.severity !== 'BLOCKING' || rule.passed),
    rules: results,
  };
}

export function requireTransition(
  scheme: { status: string; isLocked: boolean },
  expected: string,
): void {
  if (scheme.isLocked || scheme.status === 'APPROVED') {
    throw new ApiError(409, 'SCHEME_LOCKED', 'Approved schemes are locked');
  }
  if (scheme.status !== expected) {
    throw new ApiError(409, 'INVALID_STATUS_TRANSITION', `Scheme must be ${expected} to perform this action`);
  }
}

export async function writeAudit(
  tx: Prisma.TransactionClient,
  request: AuthenticatedRequest,
  action: string,
  entityType: string,
  entityId: string,
  before?: unknown,
  after?: unknown,
) {
  await tx.auditLog.create({
    data: {
      userId: request.authUser.id,
      userRole: request.authUser.role,
      action,
      entityType,
      entityId,
      details: JSON.stringify({
        ...(before !== undefined ? { before } : {}),
        ...(after !== undefined ? { after } : {}),
      }),
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    },
  });
}

export async function writeNotification(
  tx: Prisma.TransactionClient,
  recipientId: string,
  senderId: string,
  type: 'SCHEME_SUBMITTED' | 'SCHEME_RETURNED' | 'SCHEME_APPROVED',
  schemeId: string,
  title: string,
  message: string,
) {
  await tx.notification.create({
    data: {
      recipientId,
      senderId,
      type,
      title,
      message,
      linkUrl: `/schemes/${schemeId}`,
    },
  });
}
