import { afterEach, describe, expect, it, vi } from 'vitest';
import PDFDocument from 'pdfkit';
import { prisma } from '../../common/prisma.js';
import { ApiError } from './errors.js';
import { contentSchema, normalizeAssessmentMarks, replaceSchemeContent, schemeContent, validateScheme } from './scheme.js';
import { buildConsolidatedAssessmentRows, drawConsolidatedAssessmentChart, drawSignatureSection, drawTeachingMethodologySection, formatDownloadDate, renderTeachingSchemePdf, validateContentReferences } from './scheme.routes.js';

const courseOutcomeId = 'c0a80123-4567-4890-8123-456789abcdef';
const programOutcomeId = 'c0a80123-4567-4890-8123-456789abcdee';
const unitId = 'c0a80123-4567-4890-8123-456789abcded';

function pdfPageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
}

function pdfScheme() {
  return {
    documentId: null,
    signatures: [],
    status: 'DRAFT',
    course: {
      code: 'CS101',
      title: 'Foundations of Computing',
      department: { code: 'CSE', name: 'Computer Science and Engineering', hod: null },
      program: { name: 'Bachelor of Technology' },
    },
    semester: { semesterNumber: 1 },
    faculty: { fullName: 'Prof. Faculty Example' },
    academicYear: '2026-2027',
    credits: 4,
    lectureHours: 3,
    tutorialHours: 1,
    practicalHours: 0,
    currentVersion: 0,
    approvedAt: null,
    approvedBy: null,
  } as never;
}

describe('teaching scheme content', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes assessment marks proportionally and distributes rounding cents exactly', () => {
    const original = [50, 20, 30, 50];
    const mapped = normalizeAssessmentMarks(original.map((maxMarks) => ({ maxMarks })));

    expect(mapped).toEqual([33.34, 13.33, 20, 33.33]);
    expect(mapped.reduce((sum, marks) => sum + marks, 0)).toBe(100);
    expect(original).toEqual([50, 20, 30, 50]);
  });

  it('leaves a 100-mark assessment plan unchanged and scales totals below 100', () => {
    expect(normalizeAssessmentMarks([{ maxMarks: 50 }, { maxMarks: 20 }, { maxMarks: 30 }]))
      .toEqual([50, 20, 30]);
    expect(normalizeAssessmentMarks([{ maxMarks: 10 }, { maxMarks: 20 }]))
      .toEqual([33.33, 66.67]);
  });

  it('rejects zero, negative, and non-finite original assessment marks', () => {
    const base = { title: 'Exam', componentType: 'EXAM', unitIds: [], courseOutcomeIds: [] };
    for (const maxMarks of [0, -1, Number.POSITIVE_INFINITY]) {
      expect(contentSchema.safeParse({ assessments: [{ ...base, maxMarks }] }).success).toBe(false);
    }
    expect(contentSchema.safeParse({
      assessments: [{ ...base, maxMarks: 10, classification: 'X' }],
    }).success).toBe(false);
    expect(contentSchema.safeParse({
      assessments: [{
        title: 'Internal assessment',
        componentType: 'IA',
        maxMarks: 1,
        unitIds: [],
        subcomponents: [{ title: 'Zero marks', description: 'No allocation', marks: 0 }],
      }],
    }).success).toBe(false);
  });

  it('builds consolidated chart rows with classification, evaluation pattern, and legacy mark fallback', () => {
    expect(buildConsolidatedAssessmentRows([
      { componentType: 'ESE', title: '50 MCQs', classification: 'E', maxMarks: 50, normalizedMarks: 33.34 },
      { componentType: 'IA', title: 'Assignments', classification: 'I', maxMarks: 100, normalizedMarks: null },
    ])).toEqual([
      { scheme: 'ESE', originalMarks: 50, normalizedMarks: 33.33, component: 'E', evaluationPattern: '50 MCQs' },
      { scheme: 'IA', originalMarks: 100, normalizedMarks: 66.67, component: 'I', evaluationPattern: 'Assignments' },
    ]);
  });

  it('renders methodology titles and descriptions in the PDF document', async () => {
    const document = new PDFDocument({ margin: 48, size: 'A4' });
    const textSpy = vi.spyOn(document, 'text');
    const rendered = new Promise<void>((resolve, reject) => {
      document.on('data', () => undefined);
      document.on('error', reject);
      document.on('end', resolve);
    });

    drawTeachingMethodologySection(document, [{
      methodology: 'Project-based learning',
      description: 'Students complete a guided project in stages.',
    }]);
    document.end();

    await rendered;
    const renderedText = textSpy.mock.calls.map(([text]) => String(text)).join('\n');
    expect(renderedText).toContain('Teaching Methodology');
    expect(renderedText).toContain('Project-based learning');
    expect(renderedText).toContain('Students complete a guided project in stages.');
  });

  it('includes saved methodology entries in the shared scheme PDF renderer', async () => {
    const textSpy = vi.spyOn(PDFDocument.prototype, 'text');
    const pdf = await renderTeachingSchemePdf(pdfScheme(), {
      course: { code: 'CS101', title: 'Foundations of Computing', program: 'B.Tech', academicYear: '2026-2027', semester: 1 },
      courseObjective: 'Introduce core computing concepts.',
      courseOutcomes: [],
      units: [],
      teachingMethodologies: [{
        methodology: 'Case-based instruction',
        description: 'Discuss practical cases during each lecture.',
      }],
      coPoMappings: [],
      learningResources: [],
      references: [],
      assessments: [],
    }, new Date(2026, 0, 9));

    const renderedText = textSpy.mock.calls.map(([text]) => String(text)).join('\n');
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(renderedText).toContain('Case-based instruction');
    expect(renderedText).toContain('Discuss practical cases during each lecture.');
  });

  it('uses visible placeholders when assessment component labels are blank', () => {
    expect(buildConsolidatedAssessmentRows([{
      componentType: '',
      title: '',
      maxMarks: 100,
    }])).toEqual([
      { scheme: 'Component', originalMarks: 100, normalizedMarks: 100, component: '—', evaluationPattern: '—' },
    ]);
  });

  it('renders the consolidated assessment chart with wrapped rows and repeated page headers', async () => {
    const assessments = Array.from({ length: 14 }, (_, index) => ({
      componentType: `Component ${index + 1}`,
      title: 'Five activities with detailed evaluation criteria and conversion information. '.repeat(5),
      classification: index % 2 === 0 ? 'I' : 'P',
      maxMarks: 10,
    }));
    const document = new PDFDocument({ margin: 48, size: 'A4' });
    const textSpy = vi.spyOn(document, 'text');
    const fillColorSpy = vi.spyOn(document, 'fillColor');
    const addPageSpy = vi.spyOn(document, 'addPage');
    const rendered = new Promise<void>((resolve, reject) => {
      document.on('data', () => undefined);
      document.on('error', reject);
      document.on('end', resolve);
    });

    drawConsolidatedAssessmentChart(document, assessments);
    document.end();

    await rendered;
    const renderedText = textSpy.mock.calls
      .map(([text]) => Array.isArray(text) ? text.join(' ') : text)
      .join('\n');
    expect(addPageSpy).toHaveBeenCalled();
    expect(renderedText).toContain('Consolidated Chart for Assessment Scheme');
    expect(renderedText).toContain('Evaluation Pattern');
    expect(renderedText).toContain('Component 14');
    expect(renderedText).toContain('Standardized total: 100 marks');
    expect((renderedText.match(/Evaluation Pattern/g) ?? []).length).toBeGreaterThan(1);
    expect(fillColorSpy.mock.calls.filter(([color]) => color === '#0f172a').length).toBeGreaterThanOrEqual(12);
  });

  it('formats the PDF generation date and renders named faculty and HOD signature blocks', async () => {
    const generatedAt = new Date(2026, 0, 9);
    expect(formatDownloadDate(generatedAt)).toBe('09/01/2026');

    const document = new PDFDocument({ margin: 48, size: 'A4' });
    const textSpy = vi.spyOn(document, 'text');
    const rendered = new Promise<void>((resolve, reject) => {
      document.on('data', () => undefined);
      document.on('error', reject);
      document.on('end', resolve);
    });
    const signaturePixel = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=',
      'base64',
    );
    drawSignatureSection(document, 'Faculty Example', 'HOD Example', signaturePixel, signaturePixel, generatedAt);
    document.end();

    await rendered;
    const renderedText = textSpy.mock.calls.map(([text]) => String(text)).join('\n');
    expect(renderedText).toContain('Download date: 09/01/2026');
    expect(renderedText).toContain('Faculty Example');
    expect(renderedText).toContain('HOD Example');
  });

  it('renders short and long schemes across complete pages without changing the PDF response format', async () => {
    const snapshot = {
      course: {
        code: 'CS101',
        title: 'Foundations of Computing',
        program: 'Bachelor of Technology',
        academicYear: '2026-2027',
        semester: 1,
        credits: 4,
      },
      courseObjective: 'Introduce core computing concepts.',
      theoryContactHours: 45,
      practicalContactHours: 0,
      teachingMethodologies: [{
        id: 'methodology-1',
        methodology: 'Project-based learning',
        description: 'Students complete a guided project in stages.',
      }],
      courseOutcomes: [{ id: courseOutcomeId, code: 'CO1', description: 'Explain core computing concepts.' }],
      units: [{
        unitNumber: 1,
        title: 'Foundations',
        startWeek: 1,
        endWeek: 4,
        topics: [{
          name: 'Computing systems',
          hours: 4,
          method: 'LECTURE',
          courseOutcomeIds: [courseOutcomeId],
        }],
      }],
      coPoMappings: [{
        courseOutcomeCode: 'CO1',
        programOutcomeCode: 'PO1',
        correlation: 3,
        source: 'APPROVED_SCHEME',
      }],
      learningResources: [{
        resourceType: 'TEXTBOOK',
        title: 'Introduction to Computing',
        authors: 'Example Author',
        publisher: 'Academic Press',
        url: '',
      }],
      references: [],
      assessments: [{
        componentType: 'ESE',
        title: 'Final examination',
        classification: 'E',
        maxMarks: 100,
        normalizedMarks: 100,
      }],
    };
    const shortPdf = await renderTeachingSchemePdf(pdfScheme(), snapshot, new Date(2026, 0, 9));
    const longSnapshot = {
      ...snapshot,
      courseObjective: 'A detailed course objective. '.repeat(280),
      courseOutcomes: Array.from({ length: 10 }, (_, index) => ({
        id: `outcome-${index}`,
        code: `CO${index + 1}`,
        description: `Detailed course outcome ${index + 1}. `.repeat(18),
        bloomLevel: 'UNDERSTAND',
      })),
      units: Array.from({ length: 9 }, (_, unitIndex) => ({
        unitNumber: unitIndex + 1,
        title: `Unit ${unitIndex + 1}: Advanced computing concepts and applications`,
        startWeek: unitIndex + 1,
        endWeek: unitIndex + 2,
        topics: Array.from({ length: 5 }, (_, topicIndex) => ({
          name: `Topic ${topicIndex + 1}: ${'Detailed methodology and syllabus content '.repeat(4)}`,
          hours: 2,
          method: 'DISCUSSION',
          courseOutcomeIds: [`outcome-${topicIndex}`],
        })),
      })),
      assessments: Array.from({ length: 12 }, (_, index) => ({
        componentType: `IA ${index + 1}`,
        title: `Assessment activity ${index + 1}: ${'Detailed evaluation criteria and conversion information '.repeat(4)}`,
        classification: index % 2 === 0 ? 'I' : 'P',
        maxMarks: 10,
        normalizedMarks: 100 / 12,
      })),
    };
    const longPdf = await renderTeachingSchemePdf(pdfScheme(), longSnapshot, new Date(2026, 0, 9));

    expect(shortPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdfPageCount(shortPdf)).toBeGreaterThanOrEqual(1);
    expect(pdfPageCount(longPdf)).toBeGreaterThan(pdfPageCount(shortPdf));
  });

  it('accepts structured outcomes, topic mappings, assessments, and CO–PO correlations', () => {
    const result = contentSchema.safeParse({
      courseObjective: 'Build practical DevOps skills.',
      courseOutcomes: [{ id: courseOutcomeId, code: 'CO1', description: 'Explain delivery practices.' }],
      units: [{
        id: unitId,
        unitNumber: 1,
        title: 'Foundations',
        startWeek: 1,
        endWeek: 3,
        topics: [{
          name: 'Continuous integration',
          hours: 2,
          method: 'LECTURE',
          courseOutcomeIds: [courseOutcomeId],
        }],
      }],
      assessments: [{
        title: 'Lab exercise',
        componentType: 'PRACTICAL',
        classification: 'P',
        maxMarks: 20,
        unitIds: [unitId],
        courseOutcomeIds: [courseOutcomeId],
      }],
      coPoMappings: [{
        courseOutcomeId,
        programOutcomeId,
        correlation: 3,
        source: 'APPROVED_SCHEME',
      }],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.units[0].topics[0].courseOutcomeIds).toEqual([courseOutcomeId]);
      expect(result.data.assessments[0].unitIds).toEqual([unitId]);
      expect(result.data.assessments[0].classification).toBe('P');
      expect(result.data.coPoMappings[0].correlation).toBe(3);
      expect(result.data.coPoMappings[0].source).toBe('APPROVED_SCHEME');
    }
  });

  it('accepts a null Bloom level returned for an outcome with no selected level', () => {
    const result = contentSchema.safeParse({
      courseOutcomes: [{
        code: 'CO1',
        description: 'Explain delivery practices.',
        bloomLevel: null,
      }],
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.courseOutcomes?.[0].bloomLevel).toBeNull();
  });

  it('does not require removed topic, experiment, or Bloom-distribution sections to submit', async () => {
    const result = await validateScheme({
      courseObjective: null,
      theoryContactHours: 10,
      practicalContactHours: 2,
      courseOutcomes: [],
      units: [{
        id: unitId,
        unitNumber: 1,
        title: 'Legacy unit',
        plannedStartWeek: 3,
        plannedEndWeek: 1,
        topics: [],
      }],
      assessmentPlan: [{
        id: 'assessment-id',
        title: 'Exam',
        componentType: 'ESE',
        maxMarks: 100,
        normalizedMarks: 100,
        coveredUnits: '[]',
        courseOutcomeLinks: [],
      }],
      practicalExperiments: [{
        id: 'experiment-id',
        experimentNumber: 1,
        title: 'Legacy experiment',
        description: 'Existing data',
        contactHours: 10,
        courseOutcomeLinks: [],
      }],
      bloomDistribution: [{ level: 'REMEMBER', percentage: 20 }],
      learningResources: [],
      coPoMappings: [],
      referenceBooks: '[]',
      notesToHod: null,
    } as never);

    expect(result.isValid).toBe(true);
    expect(result.rules.map((rule) => rule.code)).toEqual(['MARKS_MISMATCH']);
  });

  it('preserves approved mapping provenance when saving scheme content', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      schemeCoPoMapping: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany,
      },
    } as never;
    const input = contentSchema.parse({
      coPoMappings: [{ courseOutcomeId, programOutcomeId, correlation: 3, source: 'APPROVED_SCHEME' }],
    });

    await replaceSchemeContent(tx, 'scheme-id', input);

    expect(createMany).toHaveBeenCalledWith({
      data: [{
        teachingSchemeId: 'scheme-id',
        courseOutcomeId,
        programOutcomeId,
        correlation: 3,
        source: 'APPROVED_SCHEME',
      }],
    });
  });

  it('validates, saves, and reloads teaching methodologies on their scheme', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 });
    const tx = {
      teachingMethodology: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany,
      },
    } as never;
    const input = contentSchema.parse({
      teachingMethodologies: [
        { id: courseOutcomeId, methodology: 'Project-based learning', description: 'Students work through a guided project.' },
        { id: programOutcomeId, methodology: 'Group discussion', description: 'Students discuss case studies in teams.' },
      ],
    });

    await replaceSchemeContent(tx, 'scheme-id', input);

    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          id: courseOutcomeId,
          teachingSchemeId: 'scheme-id',
          methodology: 'Project-based learning',
          description: 'Students work through a guided project.',
          orderIndex: 1,
        },
        {
          id: programOutcomeId,
          teachingSchemeId: 'scheme-id',
          methodology: 'Group discussion',
          description: 'Students discuss case studies in teams.',
          orderIndex: 2,
        },
      ],
    });
    expect(contentSchema.safeParse({
      teachingMethodologies: [{ methodology: '  ', description: 'Missing methodology name' }],
    }).success).toBe(false);

    const reopened = schemeContent({
      courseObjective: null,
      theoryContactHours: 0,
      practicalContactHours: 0,
      courseOutcomes: [],
      units: [],
      teachingMethodologies: [{
        id: courseOutcomeId,
        methodology: 'Project-based learning',
        description: 'Students work through a guided project.',
        orderIndex: 1,
      }],
      assessmentPlan: [],
      practicalExperiments: [],
      bloomDistribution: [],
      learningResources: [],
      coPoMappings: [],
      referenceBooks: '[]',
      notesToHod: null,
    } as never);
    expect(reopened.teachingMethodologies).toEqual([{
      id: courseOutcomeId,
      methodology: 'Project-based learning',
      description: 'Students work through a guided project.',
    }]);
  });

  it('persists an optional assessment component classification', async () => {
    const create = vi.fn().mockResolvedValue({});
    const tx = {
      assessmentComponent: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        create,
      },
    } as never;
    const input = contentSchema.parse({
      assessments: [{
        title: 'Five MCQ quizzes',
        componentType: 'CSE',
        classification: 'I',
        maxMarks: 20,
        unitIds: [],
        courseOutcomeIds: [],
      }],
    });

    await replaceSchemeContent(tx, 'scheme-id', input);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        teachingSchemeId: 'scheme-id',
        componentType: 'CSE',
        classification: 'I',
        maxMarks: 20,
      }),
    });
  });

  it('validates and persists assessment subcomponents under their parent with derived marks', async () => {
    const create = vi.fn().mockResolvedValue({});
    const tx = {
      assessmentComponent: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        create,
      },
    } as never;
    const input = contentSchema.parse({
      assessments: [{
        title: 'Internal assessment',
        componentType: 'IA',
        maxMarks: 20,
        unitIds: [],
        courseOutcomeIds: [],
        subcomponents: [
          { id: courseOutcomeId, title: 'Quiz 1', description: 'First quiz', marks: 10 },
          { id: programOutcomeId, title: 'Assignment', description: 'Individual assignment', marks: 15 },
        ],
      }],
    });

    await replaceSchemeContent(tx, 'scheme-id', input);

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        componentType: 'IA',
        maxMarks: 25,
        normalizedMarks: 100,
        subcomponents: {
          create: [
            { id: courseOutcomeId, title: 'Quiz 1', description: 'First quiz', marks: 10 },
            { id: programOutcomeId, title: 'Assignment', description: 'Individual assignment', marks: 15 },
          ],
        },
      }),
    });
    expect(contentSchema.safeParse({
      assessments: [{
        title: 'Internal assessment',
        componentType: 'IA',
        maxMarks: 1,
        unitIds: [],
        subcomponents: [{ title: 'Invalid marks', description: 'Negative value', marks: -1 }],
      }],
    }).success).toBe(false);
  });

  it('returns saved assessment subcomponents when loading a scheme draft', () => {
    const reopened = schemeContent({
      courseObjective: null,
      theoryContactHours: 0,
      practicalContactHours: 0,
      courseOutcomes: [],
      units: [],
      assessmentPlan: [{
        id: 'assessment-id',
        title: 'Internal assessment',
        componentType: 'IA',
        maxMarks: 25,
        normalizedMarks: 100,
        coveredUnits: '[]',
        courseOutcomeLinks: [],
        subcomponents: [{
          id: 'subcomponent-id',
          title: 'Quiz 1',
          description: 'First quiz',
          marks: 25,
        }],
      }],
      practicalExperiments: [],
      bloomDistribution: [],
      learningResources: [],
      coPoMappings: [],
      referenceBooks: '[]',
      notesToHod: null,
    } as never);

    expect(reopened.assessments[0].subcomponents).toEqual([{
      id: 'subcomponent-id',
      title: 'Quiz 1',
      description: 'First quiz',
      marks: 25,
    }]);
  });

  it('rejects invalid mapping strengths and non-positive instructional hours', () => {
    const result = contentSchema.safeParse({
      units: [{
        unitNumber: 1,
        title: 'Foundations',
        startWeek: 1,
        endWeek: 3,
        topics: [{
          name: 'Continuous integration',
          hours: 0,
          method: 'LECTURE',
          courseOutcomeIds: [courseOutcomeId],
        }],
      }],
      coPoMappings: [{
        courseOutcomeId,
        programOutcomeId,
        correlation: 4,
      }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects course-outcome and unit links outside the submitted scheme content', async () => {
    const invalidOutcomeLink = contentSchema.parse({
      courseOutcomes: [{ id: courseOutcomeId, code: 'CO1', description: 'Explain delivery practices.' }],
      units: [{
        id: unitId,
        unitNumber: 1,
        title: 'Foundations',
        startWeek: 1,
        endWeek: 3,
        topics: [{
          name: 'Continuous integration',
          hours: 2,
          method: 'LECTURE',
          courseOutcomeIds: [programOutcomeId],
        }],
      }],
    });

    await expect(validateContentReferences('scheme-id', 'program-id', '2025-2026', invalidOutcomeLink))
      .rejects.toMatchObject({ code: 'INVALID_COURSE_OUTCOME_REFERENCE' });
  });

  it('rejects program outcomes not configured for the scheme program and year', async () => {
    vi.spyOn(prisma.programOutcome, 'findMany').mockResolvedValue([]);
    const content = contentSchema.parse({
      courseOutcomes: [{ id: courseOutcomeId, code: 'CO1', description: 'Explain delivery practices.' }],
      coPoMappings: [{ courseOutcomeId, programOutcomeId, correlation: 2 }],
    });

    await expect(validateContentReferences('scheme-id', 'program-id', '2025-2026', content))
      .rejects.toMatchObject({ code: 'INVALID_PROGRAM_OUTCOME_REFERENCE' } satisfies Partial<ApiError>);
  });
});
