import path from 'node:path';
import { readFile } from 'node:fs/promises';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../common/prisma.js';
import { ENV } from '../../config/env.js';
import { ApiError, authenticate, parse, requireAuthenticated, requireRoles } from './errors.js';
import {
  parsedSyllabusSchema,
  parseSyllabusText,
  suggestCoPoMappings,
  type ParsedSyllabus,
} from './syllabus-extraction.js';

const querySchema = z.object({ assignmentId: z.string().uuid() });
const extractQuerySchema = querySchema.extend({ documentId: z.string().uuid().optional() });
const mediaTypes: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export type SyllabusAssignment = {
  id: string;
  courseId: string;
  academicYear: string;
  semesterId: string;
  semester: { semesterNumber: number };
  course: { id: string; code: string; title: string; programId: string };
};

export async function persistSyllabusExtraction(
  documentId: string,
  assignment: SyllabusAssignment,
  parsed: ParsedSyllabus,
  documentSemesterId: string | null = assignment.semesterId,
  uploadedById?: string,
): Promise<void> {
  const persisted = await prisma.academicDocument.updateMany({
    where: {
      id: documentId,
      courseId: assignment.courseId,
      semesterId: documentSemesterId,
      academicYear: assignment.academicYear,
      documentType: 'SYLLABUS',
      ...(uploadedById ? { uploadedById } : {}),
    },
    data: { extractedSyllabus: JSON.stringify(parsed) },
  });
  if (persisted.count !== 1) {
    throw new ApiError(409, 'SYLLABUS_DOCUMENT_CHANGED', 'The syllabus document changed while it was being processed. Try again.');
  }
}

async function extractSyllabus(
  buffer: Buffer,
  filename: string,
  mimetype: string,
  request: FastifyRequest,
) {
  const extension = path.extname(filename).toLowerCase();
  if (!mediaTypes[extension] || mimetype !== mediaTypes[extension]) {
    throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only valid PDF or DOCX syllabi are accepted');
  }
  const signatureIsValid = extension === '.pdf'
    ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    : buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!signatureIsValid) throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'File content does not match the declared type');

  let text: string;
  try {
    text = extension === '.pdf'
      ? (await pdfParse(buffer)).text
      : (await mammoth.extractRawText({ buffer })).value;
  } catch (error) {
    request.log.warn({ err: error }, 'Unable to extract text from syllabus document');
    throw new ApiError(422, 'DOCUMENT_PARSE_FAILED', 'The syllabus could not be read. Check the file or upload a text-based PDF/DOCX.');
  }
  if (!text.trim()) {
    throw new ApiError(422, 'NO_READABLE_TEXT', 'No readable text was found. Scanned PDFs require OCR before extraction.');
  }
  if (text.length > 300_000) {
    throw new ApiError(413, 'DOCUMENT_TEXT_TOO_LARGE', 'The extracted syllabus text exceeds the supported size');
  }

  return parseSyllabusText(text);
}

function decodeStoredSyllabus(source: string, request: FastifyRequest): ParsedSyllabus {
  try {
    const stored: unknown = JSON.parse(source);
    const result = parsedSyllabusSchema.safeParse(stored);
    if (result.success) return result.data;
  } catch (error) {
    request.log.error({ err: error }, 'Stored syllabus extraction is not valid JSON');
  }
  throw new ApiError(500, 'SYLLABUS_DATA_INVALID', 'The saved syllabus extraction is invalid. Re-upload and extract the syllabus again.');
}

async function syllabusDetails(
  parsed: ParsedSyllabus,
  assignment: SyllabusAssignment,
  documentId?: string,
) {
  const [programOutcomes, approvedScheme] = await Promise.all([
    prisma.programOutcome.findMany({
      where: { programId: assignment.course.programId, academicYear: assignment.academicYear },
      select: { id: true, code: true, description: true, outcomeType: true },
      orderBy: { code: 'asc' },
    }),
    prisma.teachingScheme.findFirst({
      where: {
        courseId: assignment.courseId,
        semesterId: assignment.semesterId,
        academicYear: assignment.academicYear,
        status: 'APPROVED',
        deletedAt: null,
      },
      select: {
        coPoMappings: {
          select: {
            correlation: true,
            courseOutcome: { select: { code: true } },
            programOutcome: { select: { id: true, code: true } },
          },
        },
      },
      orderBy: { approvedAt: 'desc' },
    }),
  ]);
  const courseOutcomeCodes = new Set(parsed.courseOutcomes.map((outcome) => outcome.code.toUpperCase()));
  const approvedMappings = (approvedScheme?.coPoMappings ?? [])
    .filter((mapping) => courseOutcomeCodes.has(mapping.courseOutcome.code.toUpperCase()))
    .map((mapping) => ({
      courseOutcomeCode: mapping.courseOutcome.code,
      programOutcomeId: mapping.programOutcome.id,
      programOutcomeCode: mapping.programOutcome.code,
      correlation: mapping.correlation,
      source: 'APPROVED_SCHEME' as const,
    }));

  return {
    ...parsed,
    ...(documentId ? { syllabusDocumentId: documentId } : {}),
    course: { id: assignment.course.id, code: assignment.course.code, title: assignment.course.title },
    academicYear: assignment.academicYear,
    semesterId: assignment.semesterId,
    detectedCourseCode: parsed.subjectCode,
    courseCodeMatchesAssignment: !parsed.subjectCode
      || parsed.subjectCode.replace(/[^A-Z0-9]/g, '') === assignment.course.code.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    programOutcomes,
    approvedMappings,
    suggestedMappings: suggestCoPoMappings(parsed.courseOutcomes, programOutcomes),
  };
}

export async function registerSyllabusRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/syllabus/latest', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const { assignmentId } = parse(querySchema, request.query);
    const assignment = await prisma.courseFacultyAssignment.findFirst({
      where: { id: assignmentId, facultyId: request.authUser.id },
      include: { course: true, semester: true },
    });
    if (!assignment) throw new ApiError(404, 'NOT_FOUND', 'Assigned course not found');

    const documents = await prisma.academicDocument.findMany({
      where: {
        courseId: assignment.courseId,
        academicYear: assignment.academicYear,
        documentType: 'SYLLABUS',
        OR: [{ semesterId: assignment.semesterId }, { semesterId: null }],
      },
      select: {
        id: true,
        semesterId: true,
        originalName: true,
        storageName: true,
        mediaType: true,
        extractedSyllabus: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const document = documents.find((item) => item.semesterId === assignment.semesterId)
      ?? (assignment.course.semesterNumber === assignment.semester.semesterNumber
        ? documents.find((item) => item.semesterId === null)
        : undefined);
    if (!document) return { syllabus: null };

    let parsed: ParsedSyllabus;
    if (document.extractedSyllabus) {
      parsed = decodeStoredSyllabus(document.extractedSyllabus, request);
    } else {
      const buffer = await readFile(path.join(ENV.UPLOAD_DIR, 'academic-documents', document.storageName));
      parsed = await extractSyllabus(buffer, document.originalName, document.mediaType, request);
      await persistSyllabusExtraction(document.id, assignment, parsed, document.semesterId);
    }
    return {
      syllabus: await syllabusDetails(parsed, assignment, document.id),
    };
  });

  app.post('/syllabus/extract', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const { assignmentId, documentId } = parse(extractQuerySchema, request.query);
    const assignment = await prisma.courseFacultyAssignment.findFirst({
      where: { id: assignmentId, facultyId: request.authUser.id },
      include: { course: true, semester: true },
    });
    if (!assignment) throw new ApiError(404, 'NOT_FOUND', 'Assigned course not found');

    let parsed: ParsedSyllabus;
    if (documentId) {
      const document = await prisma.academicDocument.findFirst({
        where: {
          id: documentId,
          courseId: assignment.courseId,
          semesterId: assignment.semesterId,
          academicYear: assignment.academicYear,
          documentType: 'SYLLABUS',
          uploadedById: request.authUser.id,
        },
        select: { id: true, originalName: true, storageName: true, mediaType: true },
      });
      if (!document) throw new ApiError(404, 'NOT_FOUND', 'Syllabus document was not found for this course assignment');
      const buffer = await readFile(path.join(ENV.UPLOAD_DIR, 'academic-documents', document.storageName));
      parsed = await extractSyllabus(buffer, document.originalName, document.mediaType, request);
      await persistSyllabusExtraction(document.id, assignment, parsed, assignment.semesterId, request.authUser.id);
    } else {
      const upload = await request.file();
      if (!upload) throw new ApiError(400, 'FILE_REQUIRED', 'A syllabus file is required when no document ID is provided');
      const buffer = await upload.toBuffer();
      parsed = await extractSyllabus(buffer, upload.filename, upload.mimetype, request);
    }
    return {
      syllabus: await syllabusDetails(parsed, assignment, documentId),
    };
  });
}