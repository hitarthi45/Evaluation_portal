import { z } from 'zod';

export interface ExtractedCourseOutcome {
  code: string;
  description: string;
  source: 'DOCUMENT' | 'SUGGESTED';
  official: false;
}

export interface ExtractedSyllabusUnit {
  number: number;
  title: string;
  topics: Array<{ title: string; subtopics: string[] }>;
}

export interface ParsedSyllabus {
  subjectCode: string | null;
  subjectTitle: string | null;
  objectives: string[];
  courseOutcomes: ExtractedCourseOutcome[];
  units: ExtractedSyllabusUnit[];
}

export const parsedSyllabusSchema = z.object({
  subjectCode: z.string().nullable(),
  subjectTitle: z.string().nullable(),
  objectives: z.array(z.string()),
  courseOutcomes: z.array(z.object({
    code: z.string(),
    description: z.string(),
    source: z.enum(['DOCUMENT', 'SUGGESTED']),
    official: z.literal(false),
  })),
  units: z.array(z.object({
    number: z.number().int(),
    title: z.string(),
    topics: z.array(z.object({
      title: z.string(),
      subtopics: z.array(z.string()),
    })),
  })),
});

const unitPattern = /^\s*(?:unit|module|chapter)\s+([0-9]+|[ivxlcdm]+)(?:\s*[:.\-–]\s*|\s+)?(.*)$/i;
const courseOutcomePattern = /^\s*(CO\s*[-]?\s*\d+)\s*[:.)\-–]\s*(.+)$/i;
const courseCodePattern = /^\s*(?:course|subject)\s*(?:code|no\.?)\s*[:\-]\s*([A-Z0-9][A-Z0-9/_-]{1,24})\b/i;
const courseTitlePattern = /^\s*(?:course|subject)\s*(?:title|name)\s*[:\-]\s*(.+)$/i;
const objectiveHeading = /^\s*(?:course\s+)?objectives?\b(?:\s+of\s+(?:the\s+)?course)?\s*[:\-]?\s*(.*)$/i;
const outcomesHeading = /^\s*(?:course\s+)?outcomes?\b(?:\s*\([^)]*\))?\s*[:\-]?\s*$/i;
const otherSectionHeading = /^\s*(?:assessment|evaluation|textbooks?|references?|prerequisites?|course\s+contents?)(?:\s*\([^)]*\))?\s*[:\-]?\s*$/i;

function romanToNumber(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  let previous = 0;
  for (const char of value.toUpperCase().split('').reverse()) {
    const current = values[char] ?? 0;
    total += current < previous ? -current : current;
    previous = Math.max(previous, current);
  }
  return total;
}

function cleanListItem(line: string): { text: string; indent: number } {
  const indent = line.match(/^\s*/)?.[0].length ?? 0;
  return {
    text: line.trim().replace(/^(?:[-*•▪◦]|\d+[.)])\s*/, '').trim(),
    indent,
  };
}

function uniqueLines(lines: string[]): string[] {
  return [...new Set(lines.map((line) => line.trim()).filter(Boolean))];
}

function makeSuggestedOutcomes(objectives: string[], units: ExtractedSyllabusUnit[]): ExtractedCourseOutcome[] {
  const candidates = objectives.length
    ? objectives
    : units.flatMap((unit) => unit.topics.map((topic) => `Explain the key concepts and applications of ${topic.title}.`));
  return uniqueLines(candidates).slice(0, 8).map((description, index) => ({
    code: `CO${index + 1}`,
    description,
    source: 'SUGGESTED',
    official: false,
  }));
}

export function parseSyllabusText(source: string): ParsedSyllabus {
  const text = source.replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  let subjectCode: string | null = null;
  let subjectTitle: string | null = null;
  let objectives: string[] = [];
  const courseOutcomes: ExtractedCourseOutcome[] = [];
  const units: ExtractedSyllabusUnit[] = [];
  let currentUnit: ExtractedSyllabusUnit | null = null;
  let lastTopic: ExtractedSyllabusUnit['topics'][number] | null = null;
  let collectingObjectives = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const codeMatch = line.match(courseCodePattern);
    if (codeMatch && !subjectCode) subjectCode = codeMatch[1].toUpperCase();
    const titleMatch = line.match(courseTitlePattern);
    if (titleMatch && !subjectTitle) subjectTitle = titleMatch[1].trim();

    const outcomeMatch = line.match(courseOutcomePattern);
    if (outcomeMatch) {
      courseOutcomes.push({
        code: outcomeMatch[1].replace(/\s+/g, '').toUpperCase(),
        description: outcomeMatch[2].trim(),
        source: 'DOCUMENT',
        official: false,
      });
      collectingObjectives = false;
      continue;
    }

    const objectiveMatch = line.match(objectiveHeading);
    if (objectiveMatch) {
      collectingObjectives = true;
      const inlineObjective = objectiveMatch[1].trim();
      if (inlineObjective) objectives.push(inlineObjective);
      continue;
    }
    if (outcomesHeading.test(line)) {
      collectingObjectives = false;
      continue;
    }
    if (otherSectionHeading.test(line)) {
      collectingObjectives = false;
      continue;
    }

    const unitMatch = rawLine.match(unitPattern);
    if (unitMatch) {
      if (currentUnit) units.push(currentUnit);
      const number = romanToNumber(unitMatch[1]);
      currentUnit = { number, title: unitMatch[2].trim() || `Unit ${number}`, topics: [] };
      lastTopic = null;
      collectingObjectives = false;
      continue;
    }

    if (collectingObjectives) {
      const { text: item } = cleanListItem(rawLine);
      if (item && !courseOutcomePattern.test(item)) objectives.push(item);
      continue;
    }

    if (currentUnit) {
      const { text: item, indent } = cleanListItem(rawLine);
      if (!item || otherSectionHeading.test(item)) continue;
      if (indent > 0 && lastTopic) {
        lastTopic.subtopics.push(item);
      } else {
        lastTopic = { title: item, subtopics: [] };
        currentUnit.topics.push(lastTopic);
      }
    }
  }

  if (currentUnit) units.push(currentUnit);
  objectives = uniqueLines(objectives);
  const extractedOutcomes = [...new Map(courseOutcomes.map((outcome) => [outcome.code, outcome])).values()];

  return {
    subjectCode,
    subjectTitle,
    objectives,
    courseOutcomes: extractedOutcomes.length ? extractedOutcomes : makeSuggestedOutcomes(objectives, units),
    units,
  };
}

const stopWords = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'of', 'on', 'or', 'the', 'to', 'with', 'course', 'outcome',
  'understand', 'learn', 'knowledge', 'ability', 'able', 'students', 'student',
]);

function tokens(value: string): Set<string> {
  return new Set(
    value.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((token) => !stopWords.has(token)) ?? [],
  );
}

export function suggestCoPoMappings(
  courseOutcomes: ExtractedCourseOutcome[],
  programOutcomes: Array<{ id: string; code: string; description: string }>,
) {
  return courseOutcomes.flatMap((courseOutcome) => {
    const coTokens = tokens(courseOutcome.description);
    if (!coTokens.size) return [];
    const matches = programOutcomes.map((programOutcome) => {
      const poTokens = tokens(`${programOutcome.code} ${programOutcome.description}`);
      const overlap = [...coTokens].filter((token) => poTokens.has(token)).length;
      const score = overlap / new Set([...coTokens, ...poTokens]).size;
      return { programOutcome, score };
    }).filter((candidate) => candidate.score >= 0.12)
      .sort((left, right) => right.score - left.score)
      .slice(0, 3);

    return matches.map(({ programOutcome, score }) => ({
      courseOutcomeCode: courseOutcome.code,
      programOutcomeId: programOutcome.id,
      programOutcomeCode: programOutcome.code,
      programOutcomeDescription: programOutcome.description,
      score: Number(score.toFixed(2)),
      suggestedCorrelation: score >= 0.5 ? 3 : score >= 0.25 ? 2 : 1,
      source: 'SUGGESTED' as const,
      official: false as const,
    }));
  });
}