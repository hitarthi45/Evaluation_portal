import { describe, expect, it } from 'vitest';
import { parseSyllabusText, suggestCoPoMappings } from './syllabus-extraction.js';

describe('syllabus extraction', () => {
  it('extracts course metadata, explicit outcomes, and unit topics', () => {
    const result = parseSyllabusText([
      'Course Code: CS301',
      'Course Title: Data Systems',
      'Course Objectives:',
      '- Understand relational data models',
      'Course Outcomes:',
      'CO1: Design relational schemas',
      'Unit I: Database Foundations',
      '- Data models',
      '  - Relational model',
      'Unit 2: Query Processing',
      '- SQL execution',
    ].join('\n'));

    expect(result.subjectCode).toBe('CS301');
    expect(result.subjectTitle).toBe('Data Systems');
    expect(result.objectives).toEqual(['Understand relational data models']);
    expect(result.courseOutcomes).toEqual([
      { code: 'CO1', description: 'Design relational schemas', source: 'DOCUMENT', official: false },
    ]);
    expect(result.units).toEqual([
      { number: 1, title: 'Database Foundations', topics: [{ title: 'Data models', subtopics: ['Relational model'] }] },
      { number: 2, title: 'Query Processing', topics: [{ title: 'SQL execution', subtopics: [] }] },
    ]);
  });

  it('creates explicitly marked suggestions if no course outcomes are present', () => {
    const result = parseSyllabusText([
      'Course Objectives: Analyze algorithms for efficiency',
      '- Analyze algorithms for efficiency',
      'Unit 1: Algorithms',
      '- Sorting methods',
    ].join('\n'));

    expect(result.courseOutcomes).toEqual([
      { code: 'CO1', description: 'Analyze algorithms for efficiency', source: 'SUGGESTED', official: false },
    ]);
  });

  it('suggests only lexical CO-PO matches and never marks them official', () => {
    const result = suggestCoPoMappings(
      [{ code: 'CO1', description: 'Design secure computer networks', source: 'DOCUMENT', official: false }],
      [
        { id: 'po-1', code: 'PO1', description: 'Design network systems and infrastructure' },
        { id: 'po-2', code: 'PO2', description: 'Apply mathematical analysis' },
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      courseOutcomeCode: 'CO1',
      programOutcomeId: 'po-1',
      source: 'SUGGESTED',
      official: false,
    });
  });
});