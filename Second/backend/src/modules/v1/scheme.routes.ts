import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { prisma } from '../../common/prisma.js';
import { ENV } from '../../config/env.js';
import { ApiError, authenticate, parse, requireAuthenticated, requireDepartmentHod, requireRoles } from './errors.js';
import {
  contentSchema,
  ensureEditable,
  getScopedScheme,
  idSchema,
  normalizeAssessmentMarks,
  presentScheme,
  replaceSchemeContent,
  requireTransition,
  schemeContent,
  STANDARD_ASSESSMENT_TOTAL,
  statusSchema,
  validateScheme,
  writeAudit,
  writeNotification,
} from './scheme.js';
import type { AuthenticatedRequest } from './types.js';

import { z } from 'zod';
import type { Prisma } from '@prisma/client';

const schemeParams = (request: FastifyRequest) => parse(idSchema, (request.params as { schemeId?: unknown }).schemeId);
const attachmentParams = z.object({ schemeId: idSchema, attachmentId: idSchema });
const signatureParams = z.object({ schemeId: idSchema, signatureRole: z.enum(['faculty', 'hod']) });
type PdfDocument = InstanceType<typeof PDFDocument>;

function assertFacultyOwner(request: AuthenticatedRequest) {
  if (request.authUser.role !== 'FACULTY') {
    throw new ApiError(403, 'FORBIDDEN', 'Only faculty can perform this action');
  }
}

function assertHod(request: AuthenticatedRequest, departmentId: string) {
  if (request.authUser.role !== 'FACULTY' || !request.authUser.isHod) {
    throw new ApiError(403, 'FORBIDDEN', 'Only an HOD can perform this action');
  }
  if (!request.authUser.departmentId || request.authUser.departmentId !== departmentId) {
    throw new ApiError(404, 'NOT_FOUND', 'Scheme not found');
  }
}

function safeFilename(filename: string): string {
  const cleaned = filename
    .replace(/[\\/]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .trim()
    .replace(/^\.+/, '');
  return cleaned.slice(0, 180) || 'attachment';
}

function jsonSnapshot(value: unknown): string {
  return JSON.stringify(value);
}

export async function validateContentReferences(
  schemeId: string,
  programId: string,
  academicYear: string,
  input: z.infer<typeof contentSchema>,
) {
  const existingOutcomes = input.courseOutcomes === undefined
    ? await prisma.courseOutcome.findMany({ where: { teachingSchemeId: schemeId }, select: { id: true } })
    : input.courseOutcomes.flatMap((outcome) => outcome.id ? [{ id: outcome.id }] : []);
  const outcomeIds = new Set(existingOutcomes.map((outcome) => outcome.id));
  const referencedOutcomeIds = [
    ...(input.units?.flatMap((unit) => unit.topics.flatMap((topic) => topic.courseOutcomeIds)) ?? []),
    ...(input.assessments?.flatMap((assessment) => assessment.courseOutcomeIds) ?? []),
    ...(input.practicalExperiments?.flatMap((experiment) => experiment.courseOutcomeIds) ?? []),
    ...(input.coPoMappings?.map((mapping) => mapping.courseOutcomeId) ?? []),
  ];
  if (referencedOutcomeIds.some((id) => !outcomeIds.has(id))) {
    throw new ApiError(422, 'INVALID_COURSE_OUTCOME_REFERENCE', 'Mappings must reference course outcomes in this teaching scheme');
  }

  if (input.coPoMappings?.length) {
    const programOutcomeIds = [...new Set(input.coPoMappings.map((mapping) => mapping.programOutcomeId))];
    const outcomes = await prisma.programOutcome.findMany({
      where: { id: { in: programOutcomeIds }, programId, academicYear },
      select: { id: true },
    });
    if (outcomes.length !== programOutcomeIds.length) {
      throw new ApiError(422, 'INVALID_PROGRAM_OUTCOME_REFERENCE', 'CO–PO mappings must use outcomes configured for this program and academic year');
    }
  }

  const validUnitIds = input.units === undefined
    ? new Set((await prisma.schemeUnit.findMany({ where: { teachingSchemeId: schemeId }, select: { id: true } })).map((unit) => unit.id))
    : new Set(input.units.flatMap((unit) => unit.id ? [unit.id] : []));
  if ((input.assessments?.flatMap((assessment) => assessment.unitIds) ?? []).some((id) => !validUnitIds.has(id))) {
    throw new ApiError(422, 'INVALID_UNIT_REFERENCE', 'Assessment coverage must reference units in this teaching scheme');
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(canonical);
    return items.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

function flatten(value: unknown, prefix = ''): Map<string, unknown> {
  const result = new Map<string, unknown>();
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      const pathName = prefix ? `${prefix}.${key}` : key;
      const nested = flatten(child, pathName);
      if (nested.size) {
        for (const [nestedKey, nestedValue] of nested) result.set(nestedKey, nestedValue);
      } else {
        result.set(pathName, child);
      }
    }
  } else {
    result.set(prefix, value);
  }
  return result;
}

type AssessmentChartRow = {
  scheme: string;
  originalMarks: number;
  normalizedMarks: number;
  component: string;
  evaluationPattern: string;
};

export function buildConsolidatedAssessmentRows(
  assessments: ReadonlyArray<Record<string, unknown>>,
): AssessmentChartRow[] {
  const originalMarks = assessments.map((assessment) => {
    const marks = Number(assessment.maxMarks ?? 0);
    return Number.isFinite(marks) && marks > 0 ? marks : 0;
  });
  const fallbackNormalizedMarks = normalizeAssessmentMarks(originalMarks.map((maxMarks) => ({ maxMarks })));
  const savedNormalizedMarks = assessments.map((assessment) => assessment.normalizedMarks);
  const hasCompleteSavedMarks = savedNormalizedMarks.every((marks): marks is number =>
    typeof marks === 'number' && Number.isFinite(marks) && marks >= 0);

  return assessments.map((assessment, index) => {
    const classification = assessment.classification;
    const componentType = String(assessment.componentType ?? '').trim();
    const title = String(assessment.title ?? '').trim();

    return {
      scheme: componentType || title || 'Component',
      originalMarks: originalMarks[index] ?? 0,
      normalizedMarks: hasCompleteSavedMarks
        ? savedNormalizedMarks[index] ?? 0
        : fallbackNormalizedMarks[index] ?? 0,
      component: classification === 'E' || classification === 'I' || classification === 'P' ? classification : '—',
      evaluationPattern: title || '—',
    };
  });
}

export function drawConsolidatedAssessmentChart(
  doc: PdfDocument,
  assessments: ReadonlyArray<Record<string, unknown>>,
): void {
  const rows = buildConsolidatedAssessmentRows(assessments);
  const left = doc.page.margins.left;
  const tableWidth = doc.page.width - left - doc.page.margins.right;
  const columns = [
    { title: 'Scheme', width: 92, align: 'left' as const },
    { title: 'Marks', width: 96, align: 'center' as const },
    { title: 'Component', width: 70, align: 'center' as const },
    { title: 'Evaluation Pattern', width: tableWidth - 258, align: 'left' as const },
  ];
  const headerHeight = 24;
  const pageBottom = () => doc.page.height - doc.page.margins.bottom;
  const drawHeader = (top: number) => {
    let x = left;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a');
    for (const column of columns) {
      doc.rect(x, top, column.width, headerHeight).fill('#e2e8f0');
      doc.rect(x, top, column.width, headerHeight).strokeColor('#64748b').lineWidth(0.7).stroke();
      doc.fillColor('#0f172a');
      doc.text(column.title, x + 4, top + 6, {
        width: column.width - 8,
        height: headerHeight - 10,
        align: column.align,
      });
      x += column.width;
    }
    return top + headerHeight;
  };

  const tableRows = rows.length ? rows : [{
    scheme: '—',
    originalMarks: 0,
    normalizedMarks: 0,
    component: '—',
    evaluationPattern: 'No assessment components defined',
  }];
  const rowHeightFor = (row: AssessmentChartRow) => {
    const cells = [
      row.scheme,
      `Original: ${row.originalMarks.toFixed(2)}\nMapped: ${row.normalizedMarks.toFixed(2)}`,
      row.component,
      row.evaluationPattern,
    ];
    doc.font('Helvetica').fontSize(8);
    return Math.max(
      30,
      ...cells.map((text, cellIndex) =>
        doc.heightOfString(text, { width: columns[cellIndex].width - 10 }) + 10),
    );
  };
  doc.font('Helvetica-Bold').fontSize(14);
  const titleHeight = doc.heightOfString('Consolidated Chart for Assessment Scheme', { width: tableWidth });
  if (doc.y + titleHeight + 20 + headerHeight + rowHeightFor(tableRows[0]) > pageBottom()) doc.addPage();
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a')
    .text('Consolidated Chart for Assessment Scheme', { width: tableWidth });
  doc.moveDown(0.4);
  doc.y = drawHeader(doc.y);

  for (const [index, row] of tableRows.entries()) {
    const cells = [
      row.scheme,
      `Original: ${row.originalMarks.toFixed(2)}\nMapped: ${row.normalizedMarks.toFixed(2)}`,
      row.component,
      row.evaluationPattern,
    ];
    const rowHeight = rowHeightFor(row);
    if (doc.y + rowHeight > pageBottom()) {
      doc.addPage();
      doc.y = drawHeader(doc.y);
    }

    const top = doc.y;
    let x = left;
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a');
    cells.forEach((text, cellIndex) => {
      const column = columns[cellIndex];
      doc.rect(x, top, column.width, rowHeight).fill(index % 2 === 0 ? '#ffffff' : '#f8fafc');
      doc.rect(x, top, column.width, rowHeight).strokeColor('#94a3b8').lineWidth(0.5).stroke();
      doc.fillColor('#0f172a');
      doc.text(text, x + 5, top + 5, {
        width: column.width - 10,
        height: rowHeight - 10,
        align: column.align,
        lineGap: 1,
      });
      x += column.width;
    });
    doc.y = top + rowHeight;
  }

  const totalOriginalMarks = rows.reduce((sum, row) => sum + row.originalMarks, 0);
  const totalNormalizedMarks = rows.reduce((sum, row) => sum + row.normalizedMarks, 0);
  const totalCells = [
    'Total',
    `Original: ${totalOriginalMarks.toFixed(2)}\nMapped: ${totalNormalizedMarks.toFixed(2)}`,
    '—',
    `Standardized total: ${STANDARD_ASSESSMENT_TOTAL} marks`,
  ];
  doc.font('Helvetica-Bold').fontSize(8);
  const totalHeight = Math.max(
    30,
    ...totalCells.map((text, cellIndex) =>
      doc.heightOfString(text, { width: columns[cellIndex].width - 10 }) + 10),
  );
  if (doc.y + totalHeight > pageBottom()) {
    doc.addPage();
    doc.y = drawHeader(doc.y);
  }
  const totalTop = doc.y;
  let totalX = left;
  totalCells.forEach((text, cellIndex) => {
    const column = columns[cellIndex];
    doc.rect(totalX, totalTop, column.width, totalHeight).fill('#e2e8f0');
    doc.rect(totalX, totalTop, column.width, totalHeight).strokeColor('#64748b').lineWidth(0.7).stroke();
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(text, totalX + 5, totalTop + 5, {
      width: column.width - 10,
      height: totalHeight - 10,
      align: column.align,
      lineGap: 1,
    });
    totalX += column.width;
  });
  doc.y = totalTop + totalHeight;
}

const pdfColors = {
  navy: '#17365d',
  text: '#1e293b',
  muted: '#64748b',
  border: '#cbd5e1',
  pale: '#f1f5f9',
  white: '#ffffff',
};

function ensurePdfSpace(doc: PdfDocument, minimumHeight: number): void {
  if (doc.y + minimumHeight > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
    doc.y = doc.page.margins.top;
  }
}

function drawSectionHeading(doc: PdfDocument, title: string): void {
  ensurePdfSpace(doc, 50);
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.y;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(pdfColors.navy);
  const height = doc.heightOfString(title, { width });
  doc.text(title, left, top, { width });
  doc.moveTo(left, top + height + 4)
    .lineTo(left + width, top + height + 4)
    .strokeColor(pdfColors.border)
    .lineWidth(0.7)
    .stroke();
  doc.y = top + height + 12;
}

function drawPdfParagraph(
  doc: PdfDocument,
  text: string,
  options: { fontSize?: number; color?: string; indent?: number; bold?: boolean } = {},
): void {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - left - doc.page.margins.right;
  const indent = options.indent ?? 0;
  const width = contentWidth - indent;
  const fontSize = options.fontSize ?? 9.5;
  doc.font(options.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
  const measuredHeight = doc.heightOfString(text, { width, lineGap: 3 });
  ensurePdfSpace(doc, Math.min(Math.max(measuredHeight, 16), 36));
  doc.fillColor(options.color ?? pdfColors.text).text(text, left + indent, doc.y, {
    width,
    lineGap: 3,
  });
  doc.moveDown(0.25);
}

export function drawTeachingMethodologySection(
  doc: PdfDocument,
  methodologies: ReadonlyArray<Record<string, unknown>>,
): void {
  drawSectionHeading(doc, 'Teaching Methodology');
  if (!methodologies.length) {
    drawPdfParagraph(doc, 'No teaching methodology has been specified.', { color: pdfColors.muted });
    return;
  }
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  for (const entry of methodologies) {
    const methodology = String(entry.methodology ?? '').trim();
    const description = String(entry.description ?? '').trim();
    if (!methodology && !description) continue;
    doc.font('Helvetica-Bold').fontSize(9.5);
    const methodologyHeight = doc.heightOfString(methodology || 'Teaching methodology', { width: width - 10, lineGap: 3 });
    doc.font('Helvetica').fontSize(9.5);
    const descriptionHeight = description ? doc.heightOfString(description, { width: width - 20, lineGap: 3 }) : 0;
    ensurePdfSpace(doc, methodologyHeight + Math.min(descriptionHeight, 28) + 10);
    if (methodology) drawPdfParagraph(doc, methodology, { bold: true, indent: 10 });
    if (description) drawPdfParagraph(doc, description, { indent: 20 });
  }
}

function drawMetadataGrid(doc: PdfDocument, rows: Array<Array<[string, string]>>): void {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - left - doc.page.margins.right;
  const cellWidth = contentWidth / 2;
  for (const row of rows) {
    doc.font('Helvetica-Bold').fontSize(9);
    const rowHeight = Math.max(
      38,
      ...row.map(([, value]) => doc.heightOfString(value, { width: cellWidth - 16 }) + 24),
    );
    ensurePdfSpace(doc, rowHeight);
    const top = doc.y;
    row.forEach(([label, value], index) => {
      const x = left + index * cellWidth;
      doc.rect(x, top, cellWidth, rowHeight).fill(pdfColors.pale);
      doc.rect(x, top, cellWidth, rowHeight).strokeColor(pdfColors.border).lineWidth(0.6).stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(pdfColors.muted)
        .text(label.toUpperCase(), x + 8, top + 6, { width: cellWidth - 16, height: 10 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(pdfColors.text)
        .text(value || '—', x + 8, top + 17, { width: cellWidth - 16, height: rowHeight - 20 });
    });
    doc.y = top + rowHeight;
  }
  doc.moveDown(0.8);
}

function drawPageChrome(
  doc: PdfDocument,
  courseCode: string,
  department: string,
  documentId: string,
): void {
  const pages = doc.bufferedPageRange();
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  for (let pageIndex = pages.start; pageIndex < pages.start + pages.count; pageIndex += 1) {
    doc.switchToPage(pageIndex);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(pdfColors.muted)
      .text('ACADEMIC MANAGEMENT PORTAL', left, 24, { width: width * 0.58, lineBreak: false });
    doc.font('Helvetica').fontSize(7.5).fillColor(pdfColors.muted)
      .text(`${department}  |  ${courseCode}`, left + width * 0.58, 24, {
        width: width * 0.42,
        align: 'right',
        lineBreak: false,
      });
    doc.moveTo(left, 43).lineTo(left + width, 43).strokeColor(pdfColors.border).lineWidth(0.6).stroke();
    const footerY = doc.page.height - 38;
    doc.moveTo(left, footerY - 8).lineTo(left + width, footerY - 8)
      .strokeColor(pdfColors.border).lineWidth(0.6).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(pdfColors.muted)
      .text(documentId, left, footerY, { width: width * 0.65, lineBreak: false });
    doc.text(`Page ${pageIndex - pages.start + 1} of ${pages.count}`, left + width * 0.65, footerY, {
      width: width * 0.35,
      align: 'right',
      lineBreak: false,
    });
  }
}

export function formatDownloadDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

export function drawSignatureSection(
  doc: PdfDocument,
  facultyName: string,
  hodName: string,
  facultySignature?: Buffer,
  hodSignature?: Buffer,
  downloadDate = new Date(),
): void {
  const left = doc.page.margins.left;
  const contentWidth = doc.page.width - left - doc.page.margins.right;
  const blockWidth = (contentWidth - 24) / 2;
  doc.font('Helvetica-Bold').fontSize(9.5);
  const nameHeight = Math.max(
    doc.heightOfString(facultyName, { width: blockWidth }),
    doc.heightOfString(hodName, { width: blockWidth }),
  );
  const signatureTopOffset = 38;
  const blockHeight = Math.max(100, 70 + nameHeight);
  ensurePdfSpace(doc, signatureTopOffset + blockHeight + 8);

  const top = doc.y;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(pdfColors.navy)
    .text('Signatures', left, top, { width: contentWidth * 0.55 });
  doc.font('Helvetica').fontSize(9).fillColor(pdfColors.muted)
    .text(`Download date: ${formatDownloadDate(downloadDate)}`, left + contentWidth * 0.55, top + 2, {
      width: contentWidth * 0.45,
      align: 'right',
    });
  const blocksTop = top + signatureTopOffset;
  const drawBlock = (x: number, title: string, signerName: string, image?: Buffer) => {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(pdfColors.text)
      .text(title, x, blocksTop, { width: blockWidth });
    if (image) doc.image(image, x + 5, blocksTop + 16, { fit: [blockWidth - 10, 38], align: 'center', valign: 'center' });
    doc.moveTo(x, blocksTop + 62).lineTo(x + blockWidth, blocksTop + 62)
      .strokeColor(pdfColors.muted).lineWidth(0.7).stroke();
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(pdfColors.text)
      .text(signerName, x, blocksTop + 68, { width: blockWidth, lineGap: 2 });
  };
  drawBlock(left, 'Faculty Signature', facultyName, facultySignature);
  drawBlock(left + blockWidth + 24, 'Head of Department Signature', hodName, hodSignature);
  doc.y = blocksTop + blockHeight;
}

export async function renderTeachingSchemePdf(
  scheme: Awaited<ReturnType<typeof getScopedScheme>>,
  snapshot: Record<string, unknown>,
  downloadDate: Date,
): Promise<Buffer> {
  const signatureImages = await Promise.all(scheme.signatures.map(async (signature) => ({
    role: signature.role,
    image: await readFile(path.join(ENV.UPLOAD_DIR, 'signatures', signature.storageName)),
  })));
  const signatureByRole = new Map(signatureImages.map(({ role, image }) => [role, image]));
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 60, bottom: 58, left: 48, right: 48 },
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    const course = snapshot.course && typeof snapshot.course === 'object'
      ? snapshot.course as Record<string, unknown>
      : {};
    const list = (key: string) => Array.isArray(snapshot[key]) ? snapshot[key] as Array<Record<string, unknown>> : [];
    const courseCode = String(course.code ?? scheme.course.code);
    const courseTitle = String(course.title ?? scheme.course.title);
    const departmentName = `${scheme.course.department.code} — ${scheme.course.department.name}`;
    const documentId = String(scheme.documentId ?? 'DRAFT');
    const academicYear = String(course.academicYear ?? scheme.academicYear);
    const semester = String(course.semester ?? scheme.semester.semesterNumber);

    doc.font('Helvetica-Bold').fontSize(19).fillColor(pdfColors.navy)
      .text('TEACHING AND ASSESSMENT SCHEME', { align: 'center', characterSpacing: 0.4 });
    doc.moveDown(0.35);
    doc.font('Helvetica-Bold').fontSize(13).fillColor(pdfColors.text)
      .text(`${courseCode} — ${courseTitle}`, { align: 'center', lineGap: 2 });
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(9.5).fillColor(pdfColors.muted)
      .text(departmentName, { align: 'center' });
    doc.moveDown(0.9);
    drawMetadataGrid(doc, [
      [['Document ID', documentId], ['Program', String(course.program ?? scheme.course.program.name)]],
      [['Academic Year', academicYear], ['Semester', semester]],
      [['Faculty', scheme.faculty.fullName], ['Credits / L-T-P', `${String(course.credits ?? scheme.credits)} / ${scheme.lectureHours}-${scheme.tutorialHours}-${scheme.practicalHours}`]],
      [['Status', scheme.status.replace(/_/g, ' ')], ['Version', scheme.currentVersion ? `v${scheme.currentVersion}` : 'Draft']],
    ]);

    drawSectionHeading(doc, 'Course Objective');
    drawPdfParagraph(doc, typeof snapshot.courseObjective === 'string' && snapshot.courseObjective.trim()
      ? snapshot.courseObjective
      : 'Not specified');

    drawSectionHeading(doc, 'Course Outcomes');
    const courseOutcomes = list('courseOutcomes');
    if (!courseOutcomes.length) drawPdfParagraph(doc, 'No course outcomes have been specified.', { color: pdfColors.muted });
    for (const outcome of courseOutcomes) {
      const bloomLevel = outcome.bloomLevel ? ` (Bloom level: ${String(outcome.bloomLevel)})` : '';
      drawPdfParagraph(doc, `- ${String(outcome.code ?? '')} — ${String(outcome.description ?? '')}${bloomLevel}`, { indent: 10 });
    }

    drawSectionHeading(doc, 'Teaching and Examination Scheme');
    drawPdfParagraph(
      doc,
      `Contact hours — Theory: ${String(snapshot.theoryContactHours ?? course.theoryContactHours ?? '—')}  |  Practical: ${String(snapshot.practicalContactHours ?? course.practicalContactHours ?? '—')}`,
    );

    drawSectionHeading(doc, 'Teaching Plan');
    const outcomesById = new Map(list('courseOutcomes').map((outcome) => [String(outcome.id), String(outcome.code ?? '')]));
    const units = list('units');
    if (!units.length) drawPdfParagraph(doc, 'No units or topics have been specified.', { color: pdfColors.muted });
    for (const unit of units) {
      const unitTitle = `Unit ${String(unit.unitNumber ?? '')}: ${String(unit.title ?? '')}  |  Weeks ${String(unit.startWeek ?? '')}–${String(unit.endWeek ?? '')}`;
      doc.font('Helvetica-Bold').fontSize(10);
      const unitHeight = Math.max(28, doc.heightOfString(unitTitle, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 16 }) + 12);
      ensurePdfSpace(doc, unitHeight + 20);
      const unitTop = doc.y;
      const left = doc.page.margins.left;
      const width = doc.page.width - left - doc.page.margins.right;
      doc.rect(left, unitTop, width, unitHeight).fill(pdfColors.pale);
      doc.rect(left, unitTop, width, unitHeight).strokeColor(pdfColors.border).lineWidth(0.6).stroke();
      doc.font('Helvetica-Bold').fontSize(10).fillColor(pdfColors.navy)
        .text(unitTitle, left + 8, unitTop + 6, { width: width - 16, height: unitHeight - 10, lineGap: 2 });
      doc.y = unitTop + unitHeight + 4;
      const topics = Array.isArray(unit.topics) ? unit.topics as Array<Record<string, unknown>> : [];
      if (!topics.length) drawPdfParagraph(doc, 'No topics have been specified.', { color: pdfColors.muted, indent: 10 });
      for (const topic of topics) {
        const linkedOutcomeIds = Array.isArray(topic.courseOutcomeIds) ? topic.courseOutcomeIds : [];
        const linkedOutcomes = linkedOutcomeIds.map((id) => outcomesById.get(String(id))).filter((code): code is string => Boolean(code));
        const details = [
          `${String(topic.hours ?? 0)} hours`,
          topic.method ? `Teaching methodology: ${String(topic.method)}` : '',
          linkedOutcomes.length ? `COs: ${linkedOutcomes.join(', ')}` : '',
        ].filter(Boolean).join('  |  ');
        drawPdfParagraph(
          doc,
          `- ${String(topic.name ?? '')}${details ? ` — ${details}` : ''}`,
          { fontSize: 9, indent: 12 },
        );
      }
      doc.moveDown(0.4);
    }

    drawTeachingMethodologySection(doc, list('teachingMethodologies'));

    drawSectionHeading(doc, 'CO–PO / PSO Mapping');
    const mappings = list('coPoMappings');
    if (!mappings.length) drawPdfParagraph(doc, 'No CO–PO / PSO mappings have been specified.', { color: pdfColors.muted });
    for (const mapping of mappings) {
      const source = mapping.source ? `  |  Source: ${String(mapping.source).replace(/_/g, ' ')}` : '';
      drawPdfParagraph(
        doc,
        `${String(mapping.courseOutcomeCode ?? '')}  →  ${String(mapping.programOutcomeCode ?? '')}  |  Correlation: ${String(mapping.correlation ?? 0)}/3${source}`,
        { indent: 10 },
      );
    }

    drawSectionHeading(doc, 'Books and Supplementary Resources');
    const resources = list('learningResources');
    if (!resources.length) drawPdfParagraph(doc, 'No supplementary resources have been specified.', { color: pdfColors.muted });
    for (const resource of resources) {
      const details = [
        resource.authors ? String(resource.authors) : '',
        resource.publisher ? String(resource.publisher) : '',
        resource.url ? String(resource.url) : '',
      ].filter(Boolean).join(' · ');
      drawPdfParagraph(
        doc,
        `- ${String(resource.resourceType ?? '')}: ${String(resource.title ?? '')}${details ? ` — ${details}` : ''}`,
        { indent: 10 },
      );
    }
    const references = Array.isArray(snapshot.references)
      ? snapshot.references.filter((reference): reference is string => typeof reference === 'string' && Boolean(reference.trim()))
      : [];
    if (references.length) {
      drawSectionHeading(doc, 'References');
      for (const reference of references) drawPdfParagraph(doc, `- ${reference}`, { indent: 10 });
    }

    if (scheme.status === 'APPROVED' && scheme.approvedAt) {
      drawPdfParagraph(doc, `Approved by: ${scheme.approvedBy?.fullName ?? 'Head of Department'}  |  Approved at: ${scheme.approvedAt.toISOString()}`, { fontSize: 9 });
    } else {
      drawPdfParagraph(doc, `Approval status: ${scheme.status.replace(/_/g, ' ')}`, { fontSize: 9, color: pdfColors.muted });
    }
    drawConsolidatedAssessmentChart(doc, list('assessments'));
    const facultySignature = scheme.signatures.find((signature) => signature.role === 'FACULTY');
    const hodSignature = scheme.signatures.find((signature) => signature.role === 'HOD');
    drawSignatureSection(
      doc,
      facultySignature?.signer.fullName ?? scheme.faculty.fullName,
      hodSignature?.signer.fullName ?? scheme.course.department.hod?.fullName ?? scheme.approvedBy?.fullName ?? 'Head of Department',
      signatureByRole.get('FACULTY'),
      signatureByRole.get('HOD'),
      downloadDate,
    );
    drawPageChrome(doc, courseCode, scheme.course.department.code, documentId);
    doc.end();
  });
}

export async function registerSchemeRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);

  app.get('/faculty/assignments', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const query = parse(paginationSchema, request.query);
    const where = {
      facultyId: request.authUser.id,
      ...(query.academicYear ? { academicYear: query.academicYear } : {}),
      ...(query.semester ? { semester: { semesterNumber: query.semester } } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.courseFacultyAssignment.count({ where }),
      prisma.courseFacultyAssignment.findMany({
        where,
        include: { course: { include: { program: true, department: true } }, semester: true },
        orderBy: { academicYear: query.sortOrder },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return pageResult(rows.map((row) => ({
      id: row.course.id,
      assignmentId: row.id,
      programId: row.course.programId,
      semesterId: row.semesterId,
      code: row.course.code,
      title: row.course.title,
      department: { code: row.course.department.code, name: row.course.department.name },
      program: row.course.program.name,
      academicYear: row.academicYear,
      semester: row.semester.semesterNumber,
      credits: row.course.credits,
      lectureHours: row.course.lectureHours,
      tutorialHours: row.course.tutorialHours,
      practicalHours: row.course.practicalHours,
      plannedHours: row.course.totalTeachingHours,
      totalAssessmentMarks: row.course.totalAssessmentMarks,
      weekCount: row.course.weekCount,
      prerequisites: row.course.prerequisites ?? '',
      theoryContactHours: row.course.theoryContactHours || row.course.totalTeachingHours,
      practicalContactHours: row.course.practicalContactHours,
    })), total, query);
  });

  app.get('/schemes', async (request) => {
    requireAuthenticated(request);
    const query = parse(schemeListSchema, request.query);
    const where: Prisma.TeachingSchemeWhereInput = { deletedAt: null };
    const additionalFilters: Prisma.TeachingSchemeWhereInput[] = [];
    if (query.status?.length) where.status = { in: query.status };
    if (query.academicYear) where.academicYear = query.academicYear;
    if (query.semester) where.semester = { semesterNumber: query.semester };
    if (query.facultyId && (request.authUser.role !== 'FACULTY' || request.authUser.isHod)) {
      where.facultyId = query.facultyId;
    }
    if (request.authUser.role === 'FACULTY' && !request.authUser.isHod) where.facultyId = request.authUser.id;
    if (request.authUser.role === 'FACULTY' && request.authUser.isHod) {
      if (!request.authUser.departmentId) return pageResult([], 0, query);
      where.course = { departmentId: request.authUser.departmentId };
    }
    if (request.authUser.role === 'STUDENT') {
      const enrollments = await prisma.studentCourseEnrollment.findMany({
        where: { studentId: request.authUser.id },
        select: { courseId: true, semesterId: true, academicYear: true },
      });
      if (!enrollments.length) return pageResult([], 0, query);
      where.status = 'APPROVED';
      additionalFilters.push({
        OR: enrollments.map(({ courseId, semesterId, academicYear }) => ({ courseId, semesterId, academicYear })),
      });
    }
    if (query.search) {
      additionalFilters.push({ OR: [
        { course: { code: { contains: query.search } } },
        { course: { title: { contains: query.search } } },
        { faculty: { fullName: { contains: query.search } } },
      ] });
    }
    if (additionalFilters.length) where.AND = additionalFilters;
    const [total, rows] = await Promise.all([
      prisma.teachingScheme.count({ where }),
      prisma.teachingScheme.findMany({
        where,
        include: { faculty: true, course: { include: { program: true, department: true } }, semester: true, approvedBy: true, assignment: true, courseOutcomes: true, units: { include: { topics: true } }, assessmentPlan: true, attachment: true, signatures: { include: { signer: true } } },
        orderBy: { [query.sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return pageResult(rows.map((row) => normalizeListScheme(row)), total, query);
  });

  app.post('/schemes', { preHandler: requireRoles('FACULTY') }, async (request, reply) => {
    requireAuthenticated(request);
    const { assignmentId } = parse(createSchemeSchema, request.body);
    const assignment = await prisma.courseFacultyAssignment.findFirst({
      where: { id: assignmentId, facultyId: request.authUser.id },
      include: { course: true, semester: true },
    });
    if (!assignment) throw new ApiError(404, 'NOT_FOUND', 'Course assignment not found');
    const existing = await prisma.teachingScheme.findFirst({ where: { assignmentId, deletedAt: null } });
    if (existing) throw new ApiError(409, 'SCHEME_ALREADY_EXISTS', 'A scheme already exists for this assignment');
    const scheme = await prisma.teachingScheme.create({
      data: {
        assignmentId,
        courseId: assignment.courseId,
        facultyId: request.authUser.id,
        semesterId: assignment.semesterId,
        academicYear: assignment.academicYear,
        status: 'DRAFT',
        currentVersion: 0,
        lectureHours: assignment.course.lectureHours,
        tutorialHours: assignment.course.tutorialHours,
        practicalHours: assignment.course.practicalHours,
        credits: assignment.course.credits,
        totalPlannedHours: assignment.course.totalTeachingHours,
        totalAssessmentMarks: assignment.course.totalAssessmentMarks,
        theoryContactHours: assignment.course.theoryContactHours || assignment.course.totalTeachingHours,
        practicalContactHours: assignment.course.practicalContactHours,
      },
    });
    const loaded = await getScopedScheme(request, scheme.id);
    return reply.status(201).send({ scheme: presentScheme(loaded) });
  });

  app.get('/schemes/:schemeId', async (request) => {
    requireAuthenticated(request);
    const scheme = await getScopedScheme(request, schemeParams(request));
    const result = presentScheme(scheme);
    if (request.authUser.role === 'STUDENT') {
      const { notesToHod: _privateNote, ...finalScheme } = result;
      return { scheme: finalScheme };
    }
    return { scheme: result };
  });

  app.patch('/schemes/:schemeId', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    assertFacultyOwner(request);
    const id = schemeParams(request);
    const scheme = await getScopedScheme(request, id);
    await ensureEditable(scheme);
    const input = parse(contentSchema, request.body);
    await validateContentReferences(id, scheme.course.programId, scheme.academicYear, input);
    await prisma.$transaction((tx) => replaceSchemeContent(tx, id, input));
    return { scheme: presentScheme(await getScopedScheme(request, id)) };
  });

  app.get('/schemes/:schemeId/validation', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const scheme = await getScopedScheme(request, schemeParams(request));
    await ensureEditable(scheme);
    return validateScheme(scheme);
  });

  app.post('/schemes/:schemeId/submit', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    assertFacultyOwner(request);
    const id = schemeParams(request);
    const scheme = await getScopedScheme(request, id);
    await ensureEditable(scheme);
    const validation = await validateScheme(scheme);
    if (!validation.isValid) {
      throw new ApiError(422, 'SCHEME_VALIDATION_FAILED', 'Scheme has blocking validation errors', validation.rules
        .filter((rule) => rule.severity === 'BLOCKING' && !rule.passed)
        .map((rule) => ({ field: rule.fieldPath ?? '', code: rule.code, message: rule.message })));
    }
    const versionNumber = scheme.currentVersion + 1;
    const snapshot = { ...presentScheme(scheme), status: 'SUBMITTED', currentVersion: versionNumber, isLocked: true };
    const hod = await prisma.department.findUnique({ where: { id: scheme.course.departmentId }, select: { hodId: true } });
    await prisma.$transaction(async (tx) => {
      await tx.schemeVersion.create({
        data: {
          teachingSchemeId: id,
          versionNumber,
          snapshotData: jsonSnapshot(snapshot),
          submittedById: request.authUser.id,
          statusAtSnapshot: 'SUBMITTED',
        },
      });
      await tx.teachingScheme.update({
        where: { id },
        data: { status: 'SUBMITTED', currentVersion: versionNumber },
      });
      await writeAudit(tx, request, 'SCHEME_SUBMITTED', 'TEACHING_SCHEME', id, { status: scheme.status }, { status: 'SUBMITTED', versionNumber });
      if (hod?.hodId) {
        await writeNotification(tx, hod.hodId, request.authUser.id, 'SCHEME_SUBMITTED', id, 'Scheme submitted', `${scheme.course.code} was submitted for review.`);
      }
    });
    return { scheme: presentScheme(await getScopedScheme(request, id)) };
  });

  app.post('/schemes/:schemeId/start-review', { preHandler: requireDepartmentHod }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    const scheme = await getScopedScheme(request, id);
    assertHod(request, scheme.course.departmentId);
    requireTransition(scheme, 'SUBMITTED');
    await prisma.$transaction(async (tx) => {
      await tx.teachingScheme.update({ where: { id }, data: { status: 'UNDER_REVIEW' } });
      await writeAudit(tx, request, 'SCHEME_REVIEW_STARTED', 'TEACHING_SCHEME', id, { status: scheme.status }, { status: 'UNDER_REVIEW' });
    });
    return { scheme: presentScheme(await getScopedScheme(request, id)) };
  });

  app.post('/schemes/:schemeId/return', { preHandler: requireDepartmentHod }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    const input = parse(reviewDecisionSchema, request.body ?? {});
    if (!input.comment?.trim()) throw new ApiError(400, 'COMMENT_REQUIRED', 'A non-empty comment is required to return a scheme');
    const scheme = await getScopedScheme(request, id);
    assertHod(request, scheme.course.departmentId);
    requireTransition(scheme, 'UNDER_REVIEW');
    const comment = input.comment.trim();
    await prisma.$transaction(async (tx) => {
      await tx.teachingScheme.update({ where: { id }, data: { status: 'RETURNED_FOR_CORRECTION', isLocked: false } });
      await tx.workflowComment.create({
        data: {
          teachingSchemeId: id,
          authorId: request.authUser.id,
          authorRole: request.authUser.role,
          action: 'RETURN',
          commentText: comment,
          versionNumber: scheme.currentVersion,
        },
      });
      await writeAudit(tx, request, 'SCHEME_RETURNED', 'TEACHING_SCHEME', id, { status: scheme.status }, { status: 'RETURNED_FOR_CORRECTION', comment });
      await writeNotification(tx, scheme.facultyId, request.authUser.id, 'SCHEME_RETURNED', id, 'Scheme returned for correction', `${scheme.course.code} was returned for correction.`);
    });
    return { scheme: presentScheme(await getScopedScheme(request, id)) };
  });

  app.post('/schemes/:schemeId/approve', { preHandler: requireDepartmentHod }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    const input = parse(reviewDecisionSchema, request.body ?? {});
    const scheme = await getScopedScheme(request, id);
    assertHod(request, scheme.course.departmentId);
    requireTransition(scheme, 'UNDER_REVIEW');
    const comment = input.comment?.trim() ?? '';
    const documentId = `TS-${new Date().getFullYear()}-${scheme.course.code}-${randomUUID().slice(0, 5).toUpperCase()}`;
    await prisma.$transaction(async (tx) => {
      await tx.teachingScheme.update({
        where: { id },
        data: {
          status: 'APPROVED',
          isLocked: true,
          approvedById: request.authUser.id,
          approvedAt: new Date(),
          approvalComments: comment || null,
          documentId,
        },
      });
      if (comment) {
        await tx.workflowComment.create({
          data: {
            teachingSchemeId: id,
            authorId: request.authUser.id,
            authorRole: request.authUser.role,
            action: 'APPROVE',
            commentText: comment,
            versionNumber: scheme.currentVersion,
          },
        });
      }
      await writeAudit(tx, request, 'SCHEME_APPROVED', 'TEACHING_SCHEME', id, { status: scheme.status }, { status: 'APPROVED', documentId });
      await writeNotification(tx, scheme.facultyId, request.authUser.id, 'SCHEME_APPROVED', id, 'Scheme approved', `${scheme.course.code} was approved.`);
    });
    return { scheme: presentScheme(await getScopedScheme(request, id)) };
  });

  app.get('/schemes/:schemeId/pdf', async (request, reply) => {
    requireAuthenticated(request);
    const scheme = await getScopedScheme(request, schemeParams(request));
    const query = parse(z.object({ disposition: z.enum(['inline', 'attachment']).default('attachment') }), request.query);
    if (request.authUser.role === 'STUDENT' && (scheme.status !== 'APPROVED' || !scheme.isLocked)) {
      throw new ApiError(409, 'SCHEME_NOT_APPROVED', 'Only approved schemes have an official PDF');
    }
    if (scheme.status === 'APPROVED' && !scheme.isLocked) {
      throw new ApiError(409, 'SCHEME_NOT_APPROVED', 'The approved scheme is not locked');
    }
    let snapshot: Record<string, unknown>;
    if (scheme.currentVersion > 0 && ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(scheme.status)) {
      const version = await prisma.schemeVersion.findUnique({
        where: { teachingSchemeId_versionNumber: { teachingSchemeId: scheme.id, versionNumber: scheme.currentVersion } },
      });
      if (!version) throw new ApiError(409, 'VERSION_NOT_FOUND', 'The current scheme version is unavailable');
      snapshot = JSON.parse(version.snapshotData) as Record<string, unknown>;
    } else {
      snapshot = JSON.parse(JSON.stringify(presentScheme(scheme))) as Record<string, unknown>;
    }
    const pdf = await renderTeachingSchemePdf(scheme, snapshot, new Date());
    return reply
      .header('content-type', 'application/pdf')
      .header('cache-control', 'private, no-store')
      .header('content-disposition', `${query.disposition}; filename="${safeFilename(`${scheme.documentId ?? scheme.course.code}-teaching-scheme.pdf`)}"`)
      .send(pdf);
  });

  app.post('/schemes/:schemeId/signatures/:signatureRole', { preHandler: requireRoles('FACULTY') }, async (request, reply) => {
    requireAuthenticated(request);
    const { schemeId, signatureRole: requestedRole } = signatureParams.parse(request.params);
    const scheme = await getScopedScheme(request, schemeId);
    const role = requestedRole === 'faculty' ? 'FACULTY' : 'HOD';
    if (role === 'FACULTY') {
      if (request.authUser.role !== 'FACULTY' || scheme.facultyId !== request.authUser.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the scheme faculty can add the faculty signature');
      }
    } else {
      if (scheme.status !== 'APPROVED' || !scheme.isLocked) {
        throw new ApiError(409, 'SCHEME_NOT_APPROVED', 'The HOD signature can be added after the scheme is approved');
      }
      if (!request.authUser.isHod || scheme.course.department.hodId !== request.authUser.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Only the assigned department HOD can add the HOD signature');
      }
      assertHod(request, scheme.course.departmentId);
    }
    const signature = await saveSchemeSignature(request, schemeId, role);
    return reply.status(201).send({ signature });
  });

  app.get('/schemes/:schemeId/versions', { preHandler: requireRoles('FACULTY', 'ADMIN') }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    await getScopedScheme(request, id);
    const items = await prisma.schemeVersion.findMany({
      where: { teachingSchemeId: id },
      include: { submittedBy: true },
      orderBy: { versionNumber: 'desc' },
    });
    return {
      items: items.map((version) => ({
        versionNumber: version.versionNumber,
        submittedAt: version.submittedAt,
        submittedBy: safeUser(version.submittedBy),
        statusAtSnapshot: version.statusAtSnapshot,
      })),
    };
  });

  app.get('/schemes/:schemeId/versions/diff', { preHandler: requireRoles('FACULTY', 'ADMIN') }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    await getScopedScheme(request, id);
    const query = parse(versionDiffSchema, request.query);
    if (query.from === query.to) throw new ApiError(422, 'INVALID_VERSION_RANGE', 'Versions must be different');
    const [from, to] = await Promise.all([
      prisma.schemeVersion.findUnique({ where: { teachingSchemeId_versionNumber: { teachingSchemeId: id, versionNumber: query.from } } }),
      prisma.schemeVersion.findUnique({ where: { teachingSchemeId_versionNumber: { teachingSchemeId: id, versionNumber: query.to } } }),
    ]);
    if (!from || !to) throw new ApiError(404, 'NOT_FOUND', 'Scheme version not found');
    const before = canonical(JSON.parse(from.snapshotData));
    const after = canonical(JSON.parse(to.snapshotData));
    const beforeFields = flatten(before);
    const afterFields = flatten(after);
    const paths = new Set([...beforeFields.keys(), ...afterFields.keys()]);
    const changes: Array<{ path: string; kind: 'ADDED' | 'REMOVED' | 'CHANGED'; before?: unknown; after?: unknown }> = [];
    for (const fieldPath of [...paths].sort()) {
      if (!beforeFields.has(fieldPath)) {
        changes.push({ path: fieldPath, kind: 'ADDED', after: afterFields.get(fieldPath) });
      } else if (!afterFields.has(fieldPath)) {
        changes.push({ path: fieldPath, kind: 'REMOVED', before: beforeFields.get(fieldPath) });
      } else if (JSON.stringify(beforeFields.get(fieldPath)) !== JSON.stringify(afterFields.get(fieldPath))) {
        changes.push({ path: fieldPath, kind: 'CHANGED', before: beforeFields.get(fieldPath), after: afterFields.get(fieldPath) });
      }
    }
    return { fromVersion: query.from, toVersion: query.to, changes };
  });

  app.get('/schemes/:schemeId/versions/:versionNumber', { preHandler: requireRoles('FACULTY', 'ADMIN') }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    await getScopedScheme(request, id);
    const params = parse(versionParamsSchema, request.params);
    const version = await prisma.schemeVersion.findUnique({
      where: { teachingSchemeId_versionNumber: { teachingSchemeId: id, versionNumber: params.versionNumber } },
      include: { submittedBy: true },
    });
    if (!version) throw new ApiError(404, 'NOT_FOUND', 'Scheme version not found');
    return {
      version: {
        versionNumber: version.versionNumber,
        submittedAt: version.submittedAt,
        submittedBy: safeUser(version.submittedBy),
        statusAtSnapshot: version.statusAtSnapshot,
        snapshot: JSON.parse(version.snapshotData),
      },
    };
  });

  app.post('/schemes/:schemeId/attachments', { preHandler: requireRoles('FACULTY') }, async (request, reply) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    const scheme = await getScopedScheme(request, id);
    await ensureEditable(scheme);
    const attachment = await saveAttachment(request, id);
    return reply.status(201).send({ attachment });
  });

  app.put('/schemes/:schemeId/attachments/:attachmentId', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const params = attachmentParams.parse(request.params);
    const scheme = await getScopedScheme(request, params.schemeId);
    await ensureEditable(scheme);
    const existing = await prisma.attachment.findFirst({ where: { id: params.attachmentId, teachingSchemeId: scheme.id } });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Attachment not found');
    return { attachment: await saveAttachment(request, scheme.id) };
  });

  app.delete('/schemes/:schemeId/attachments/:attachmentId', { preHandler: requireRoles('FACULTY') }, async (request) => {
    requireAuthenticated(request);
    const params = attachmentParams.parse(request.params);
    const scheme = await getScopedScheme(request, params.schemeId);
    await ensureEditable(scheme);
    const existing = await prisma.attachment.findFirst({ where: { id: params.attachmentId, teachingSchemeId: scheme.id } });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Attachment not found');
    await prisma.$transaction(async (tx) => {
      await tx.attachment.delete({ where: { id: existing.id } });
      await tx.teachingScheme.update({ where: { id: scheme.id }, data: { supportingFilePath: null, supportingFileName: null } });
    });
    await unlink(path.join(ENV.UPLOAD_DIR, 'attachments', existing.storageName)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    return { message: 'Attachment deleted' };
  });

  app.get('/schemes/:schemeId/attachments/:attachmentId/download', async (request, reply) => {
    requireAuthenticated(request);
    const params = attachmentParams.parse(request.params);
    const scheme = await getScopedScheme(request, params.schemeId);
    const attachment = await prisma.attachment.findFirst({ where: { id: params.attachmentId, teachingSchemeId: scheme.id } });
    if (!attachment) throw new ApiError(404, 'NOT_FOUND', 'Attachment not found');
    const file = await readFile(path.join(ENV.UPLOAD_DIR, 'attachments', attachment.storageName));
    return reply
      .header('content-type', attachment.mediaType)
      .header('content-disposition', `attachment; filename="${attachment.originalName.replace(/["\\\r\n]/g, '_')}"`)
      .send(file);
  });

  app.get('/schemes/:schemeId/comments', { preHandler: requireRoles('FACULTY', 'ADMIN') }, async (request) => {
    requireAuthenticated(request);
    const id = schemeParams(request);
    await getScopedScheme(request, id);
    const query = parse(commentQuerySchema, request.query);
    const comments = await prisma.workflowComment.findMany({
      where: {
        teachingSchemeId: id,
        action: { in: ['RETURN', 'APPROVE'] },
        ...(query.versionNumber ? { versionNumber: query.versionNumber } : {}),
      },
      include: { author: true },
      orderBy: { createdAt: 'asc' },
    });
    return {
      items: comments.map((comment) => ({
        id: comment.id,
        schemeId: id,
        versionNumber: comment.versionNumber,
        author: safeUser(comment.author),
        action: comment.action === 'RETURN' ? 'RETURNED' : 'APPROVED',
        comment: comment.commentText,
        createdAt: comment.createdAt,
      })),
    };
  });
}

async function saveAttachment(request: FastifyRequest, schemeId: string) {
  const upload = await request.file();
  if (!upload) throw new ApiError(400, 'FILE_REQUIRED', 'An attachment file is required');
  const originalName = safeFilename(upload.filename);
  const extension = path.extname(originalName).toLowerCase();
  const allowedTypes: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  if (!allowedTypes[extension] || allowedTypes[extension] !== upload.mimetype) {
    upload.file.resume();
    throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only valid PDF or DOCX files are accepted');
  }
  let buffer: Buffer;
  try {
    buffer = await upload.toBuffer();
  } catch (error) {
    if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Attachment exceeds 10 MiB');
    }
    throw error;
  }
  const signatureValid = extension === '.pdf'
    ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    : buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (!signatureValid) throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'File content does not match the declared type');

  const directory = path.join(ENV.UPLOAD_DIR, 'attachments');
  await mkdir(directory, { recursive: true });
  const storageName = randomUUID();
  const destination = path.join(directory, storageName);
  await writeFile(destination, buffer, { flag: 'wx' });
  try {
    const saved = await prisma.$transaction(async (tx) => {
      const old = await tx.attachment.findUnique({ where: { teachingSchemeId: schemeId } });
      const row = await tx.attachment.upsert({
        where: { teachingSchemeId: schemeId },
        create: {
          teachingSchemeId: schemeId,
          originalName,
          storageName,
          mediaType: upload.mimetype,
          sizeBytes: buffer.byteLength,
        },
        update: {
          originalName,
          storageName,
          mediaType: upload.mimetype,
          sizeBytes: buffer.byteLength,
        },
      });
      await tx.teachingScheme.update({
        where: { id: schemeId },
        data: { supportingFilePath: storageName, supportingFileName: originalName },
      });
      return { row, old };
    });
    if (saved.old && saved.old.storageName !== storageName) {
      await unlink(path.join(directory, saved.old.storageName)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    return {
      id: saved.row.id,
      originalName: saved.row.originalName,
      mediaType: saved.row.mediaType,
      sizeBytes: saved.row.sizeBytes,
      createdAt: saved.row.createdAt,
    };
  } catch (error) {
    await unlink(destination).catch((cleanupError: NodeJS.ErrnoException) => {
      if (cleanupError.code !== 'ENOENT') request.log.error({ err: cleanupError }, 'Failed to remove staged upload');
    });
    throw error;
  }
}

async function saveSchemeSignature(request: AuthenticatedRequest, schemeId: string, role: 'FACULTY' | 'HOD') {
  const upload = await request.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
  if (!upload) throw new ApiError(400, 'FILE_REQUIRED', 'A PNG or JPEG signature image is required');
  const extension = path.extname(safeFilename(upload.filename)).toLowerCase();
  const allowedTypes: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
  };
  if (!allowedTypes[extension] || allowedTypes[extension] !== upload.mimetype) {
    upload.file.resume();
    throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only PNG or JPEG signature images are accepted');
  }

  let buffer: Buffer;
  try {
    buffer = await upload.toBuffer();
  } catch (error) {
    if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Signature image exceeds 2 MiB');
    }
    throw error;
  }
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if ((upload.mimetype === 'image/png' && !isPng) || (upload.mimetype === 'image/jpeg' && !isJpeg)) {
    throw new ApiError(415, 'UNSUPPORTED_FILE_TYPE', 'Image content does not match the declared type');
  }

  const directory = path.join(ENV.UPLOAD_DIR, 'signatures');
  await mkdir(directory, { recursive: true });
  const storageName = randomUUID();
  const destination = path.join(directory, storageName);
  await writeFile(destination, buffer, { flag: 'wx' });
  let saved: {
    row: { signedAt: Date };
    old: { storageName: string } | null;
  };
  try {
    saved = await prisma.$transaction(async (tx) => {
      const old = await tx.schemeSignature.findUnique({
        where: { teachingSchemeId_role: { teachingSchemeId: schemeId, role } },
      });
      const row = await tx.schemeSignature.upsert({
        where: { teachingSchemeId_role: { teachingSchemeId: schemeId, role } },
        create: {
          teachingSchemeId: schemeId,
          signerId: request.authUser.id,
          role,
          storageName,
          mediaType: upload.mimetype,
          sizeBytes: buffer.byteLength,
        },
        update: {
          signerId: request.authUser.id,
          storageName,
          mediaType: upload.mimetype,
          sizeBytes: buffer.byteLength,
          signedAt: new Date(),
        },
      });
      await writeAudit(
        tx,
        request,
        old ? 'SCHEME_SIGNATURE_REPLACED' : 'SCHEME_SIGNATURE_ADDED',
        'TEACHING_SCHEME',
        schemeId,
        old ? { role, signedAt: old.signedAt } : undefined,
        { role, signerId: request.authUser.id, signedAt: row.signedAt },
      );
      return { row, old };
    });
  } catch (error) {
    await unlink(destination).catch((cleanupError: NodeJS.ErrnoException) => {
      if (cleanupError.code !== 'ENOENT') request.log.error({ err: cleanupError }, 'Failed to remove staged signature');
    });
    throw error;
  }
  if (saved.old && saved.old.storageName !== storageName) {
    await unlink(path.join(directory, saved.old.storageName)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  return {
    role,
    signerName: request.authUser.fullName,
    signedAt: saved.row.signedAt,
  };
}

function safeUser(user: { id: string; email: string; fullName: string; role: string; departmentId: string | null }) {
  return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, departmentId: user.departmentId };
}

function normalizeListScheme(scheme: {
  id: string; documentId: string | null; assignmentId: string | null; faculty: { id: string; email: string; fullName: string; role: string; departmentId: string | null };
  course: { id: string; code: string; title: string; departmentId: string; weekCount: number; program: { name: string } };
  semester: { semesterNumber: number }; academicYear: string; credits: number; lectureHours: number; tutorialHours: number;
  practicalHours: number; totalPlannedHours: number; totalAssessmentMarks: number; status: string; currentVersion: number;
  isLocked: boolean; approvedAt: Date | null; approvedBy: { id: string; email: string; fullName: string; role: string; departmentId: string | null } | null;
  createdAt: Date; updatedAt: Date; attachment: { id: string; originalName: string; mediaType: string; sizeBytes: number; createdAt: Date } | null;
  signatures: Array<{ role: string; signer: { fullName: string }; signedAt: Date }>;
}) {
  return {
    id: scheme.id,
    documentId: scheme.documentId,
    assignmentId: scheme.assignmentId,
    faculty: safeUser(scheme.faculty),
    departmentId: scheme.course.departmentId,
    course: {
      id: scheme.course.id, code: scheme.course.code, title: scheme.course.title, program: scheme.course.program.name,
      academicYear: scheme.academicYear, semester: scheme.semester.semesterNumber, credits: scheme.credits,
      lectureHours: scheme.lectureHours, tutorialHours: scheme.tutorialHours, practicalHours: scheme.practicalHours,
      plannedHours: scheme.totalPlannedHours, totalAssessmentMarks: scheme.totalAssessmentMarks, weekCount: scheme.course.weekCount,
    },
    status: scheme.status,
    currentVersion: scheme.currentVersion,
    isLocked: scheme.isLocked,
    attachment: scheme.attachment,
    signatures: scheme.signatures.map((signature) => ({
      role: signature.role,
      signerName: signature.signer.fullName,
      signedAt: signature.signedAt,
    })),
    approvedAt: scheme.approvedAt,
    approvedBy: scheme.approvedBy ? safeUser(scheme.approvedBy) : null,
    createdAt: scheme.createdAt,
    updatedAt: scheme.updatedAt,
  };
}

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  academicYear: z.string().regex(/^\d{4}-\d{4}$/).optional(),
  semester: z.coerce.number().int().positive().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

const schemeListSchema = paginationSchema.extend({
  status: z.union([statusSchema, z.array(statusSchema)]).optional().transform((value) => value === undefined ? undefined : Array.isArray(value) ? value : [value]),
  facultyId: idSchema.optional(),
  search: z.string().max(200).optional(),
}).transform((value) => ({
  ...value,
  sortBy: ['updatedAt', 'createdAt', 'academicYear', 'status'].includes(value.sortBy ?? '') ? value.sortBy as 'updatedAt' | 'createdAt' | 'academicYear' | 'status' : 'updatedAt',
}));

const createSchemeSchema = z.object({ assignmentId: idSchema }).strict();
const reviewDecisionSchema = z.object({ comment: z.string().max(10000).optional() }).strict();
const versionDiffSchema = z.object({
  from: z.coerce.number().int().positive(),
  to: z.coerce.number().int().positive(),
});
const versionParamsSchema = z.object({ schemeId: idSchema, versionNumber: z.coerce.number().int().positive() });
const commentQuerySchema = z.object({ versionNumber: z.coerce.number().int().positive().optional() });
function pageResult<T>(items: T[], totalItems: number, query: { page: number; pageSize: number }) {
  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
  };
}
