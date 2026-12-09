import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Download, Eye, Plus, Printer, Save, Send, X } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { apiClient } from '../../services/api.client.js';
import { SchemeStatus } from '../../types/index.js';

type CourseOutcome = { id: string; code: string; description: string; bloomLevel?: string | null };
type Topic = { id: string; name: string; hours: number; method: string; courseOutcomeIds: string[] };
type Unit = { id: string; unitNumber: number; title: string; startWeek: number; endWeek: number; topics: Topic[] };
type AssessmentSubcomponent = { id: string; title: string; description: string; marks: number };
type Assessment = { id: string; title: string; componentType: string; classification?: 'E' | 'I' | 'P'; maxMarks: number; normalizedMarks?: number; unitIds: string[]; courseOutcomeIds: string[]; subcomponents: AssessmentSubcomponent[] };
type TeachingMethodologyEntry = { id: string; methodology: string; description: string };
type Experiment = { id: string; experimentNumber: number; title: string; description: string; contactHours: number; courseOutcomeIds: string[] };
type Resource = { id: string; resourceType: 'TEXTBOOK' | 'REFERENCE' | 'SUPPLEMENTARY'; title: string; authors: string; publisher: string; url: string };
type Mapping = { courseOutcomeId: string; programOutcomeId: string; correlation: number; source?: string };
type SchemeContent = {
  courseObjective: string;
  theoryContactHours: number;
  practicalContactHours: number;
  teachingMethodologies: TeachingMethodologyEntry[];
  courseOutcomes: CourseOutcome[];
  units: Unit[];
  assessments: Assessment[];
  practicalExperiments: Experiment[];
  learningResources: Resource[];
  coPoMappings: Mapping[];
  notesToHod: string;
};
type Scheme = SchemeContent & {
  id: string;
  documentId?: string | null;
  assignmentId: string | null;
  status: SchemeStatus;
  currentVersion: number;
  isLocked: boolean;
  signatures?: SchemeSignature[];
  attachment?: { id: string; originalName: string; sizeBytes: number } | null;
  course: { id: string; code: string; title: string; department: { id: string; code: string; name: string }; programId: string; program: string; academicYear: string; semester: number; credits: number; lectureHours: number; tutorialHours: number; practicalHours: number; plannedHours: number; theoryContactHours: number; practicalContactHours: number; totalAssessmentMarks: number; weekCount: number; prerequisites: string };
};
type SchemeSignature = { role: 'FACULTY' | 'HOD'; signerName: string; signedAt: string };
type Assignment = {
  assignmentId: string;
  code: string;
  title: string;
  department: { code: string; name: string };
  program: string;
  academicYear: string;
  semester: number;
};
type ProgramOutcome = { id: string; code: string; description: string; outcomeType: string };
type SyllabusExtraction = {
  syllabusDocumentId: string;
  subjectCode: string | null;
  subjectTitle: string | null;
  courseCodeMatchesAssignment: boolean;
  objectives: string[];
  courseOutcomes: Array<{ code: string; description: string; source: 'DOCUMENT' | 'SUGGESTED'; official: false }>;
  units: Array<{ number: number; title: string; topics: Array<{ title: string; subtopics: string[] }> }>;
  programOutcomes: ProgramOutcome[];
  approvedMappings: Array<{ courseOutcomeCode: string; programOutcomeId: string; programOutcomeCode: string; correlation: number; source: 'APPROVED_SCHEME' }>;
  suggestedMappings: Array<{ courseOutcomeCode: string; programOutcomeId: string; programOutcomeCode: string; suggestedCorrelation: number }>;
};
type ReviewComment = { id: string; versionNumber: number; action: string; comment: string; author: { fullName: string }; createdAt: string };
type AssessmentSubcomponentForm = { assessmentId: string; id?: string; title: string; description: string; marks: string };

const bloomLevels = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'];
const emptyContent = (): SchemeContent => ({
  courseObjective: '',
  theoryContactHours: 0,
  practicalContactHours: 0,
  teachingMethodologies: [],
  courseOutcomes: [],
  units: [],
  assessments: [],
  practicalExperiments: [],
  learningResources: [],
  coPoMappings: [],
  notesToHod: '',
});
const newId = () => crypto.randomUUID();
const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500';
const labelClass = 'block text-xs font-semibold text-slate-700';
const standardAssessmentTotal = 100;

function distributeHours(totalHours: number, count: number): number[] {
  if (count === 0) return [];
  const hoursPerTopic = totalHours / count;
  return Array.from({ length: count }, (_, index) =>
    index === count - 1 ? totalHours - hoursPerTopic * (count - 1) : hoursPerTopic);
}

function schemeContentForEditor(scheme: Scheme): SchemeContent {
  return {
    courseObjective: scheme.courseObjective,
    theoryContactHours: scheme.theoryContactHours,
    practicalContactHours: scheme.practicalContactHours,
    teachingMethodologies: scheme.teachingMethodologies ?? [],
    courseOutcomes: scheme.courseOutcomes.map(({ id, code, description, bloomLevel }) => ({
      id,
      code,
      description,
      ...(bloomLevel ? { bloomLevel } : {}),
    })),
    units: scheme.units.map(({ id, unitNumber, title, startWeek, endWeek, topics }) => ({
      id,
      unitNumber,
      title,
      startWeek,
      endWeek,
      topics: topics.map(({ id: topicId, name, hours, method, courseOutcomeIds }) => ({
        id: topicId, name, hours, method, courseOutcomeIds,
      })),
    })),
    assessments: scheme.assessments.map(({ id, title, componentType, classification, maxMarks, unitIds, courseOutcomeIds, subcomponents }) => ({
      id, title, componentType, classification, maxMarks, unitIds, courseOutcomeIds, subcomponents,
    })),
    practicalExperiments: scheme.practicalExperiments.map(({ id, experimentNumber, title, description, contactHours, courseOutcomeIds }) => ({
      id, experimentNumber, title, description, contactHours, courseOutcomeIds,
    })),
    learningResources: scheme.learningResources.map(({ id, resourceType, title, authors, publisher, url }) => ({
      id, resourceType, title, authors, publisher, url,
    })),
    coPoMappings: scheme.coPoMappings.map(({ courseOutcomeId, programOutcomeId, correlation, source }) => ({
      courseOutcomeId, programOutcomeId, correlation, source,
    })),
    notesToHod: scheme.notesToHod,
  };
}

function schemeContentForSave(content: SchemeContent) {
  return {
    courseObjective: content.courseObjective,
    theoryContactHours: content.theoryContactHours,
    practicalContactHours: content.practicalContactHours,
    teachingMethodologies: content.teachingMethodologies,
    courseOutcomes: content.courseOutcomes.map(({ bloomLevel, ...outcome }) => ({
      ...outcome,
      ...(bloomLevel ? { bloomLevel } : {}),
    })),
    assessments: content.assessments.map(({ normalizedMarks: _normalizedMarks, ...assessment }) => assessment),
    learningResources: content.learningResources,
    coPoMappings: content.coPoMappings,
    notesToHod: content.notesToHod,
  };
}

function syllabusPrefill(
  syllabus: SyllabusExtraction,
  course: Scheme['course'],
  existing: SchemeContent = emptyContent(),
): SchemeContent {
  const courseOutcomes = [...existing.courseOutcomes];
  const outcomeIdByCode = new Map(courseOutcomes.map((outcome) => [outcome.code.toUpperCase(), outcome.id]));
  for (const outcome of syllabus.courseOutcomes) {
    const key = outcome.code.toUpperCase();
    if (!outcomeIdByCode.has(key)) {
      const id = newId();
      courseOutcomes.push({ id, code: outcome.code, description: outcome.description });
      outcomeIdByCode.set(key, id);
    }
  }
  const importedOutcomeIds = syllabus.courseOutcomes.flatMap((outcome) => {
    const id = outcomeIdByCode.get(outcome.code.toUpperCase());
    return id ? [id] : [];
  });
  const topicCount = syllabus.units.reduce((sum, unit) => sum + unit.topics.length, 0);
  const topicHours = distributeHours(course.theoryContactHours || course.plannedHours, topicCount);
  let topicIndex = 0;
  const units = syllabus.units.map((unit, index) => {
    const startWeek = Math.min(course.weekCount, Math.floor(index * course.weekCount / Math.max(syllabus.units.length, 1)) + 1);
    const endWeek = Math.min(course.weekCount, Math.max(startWeek, Math.floor((index + 1) * course.weekCount / Math.max(syllabus.units.length, 1))));
    return {
      id: newId(),
      unitNumber: unit.number,
      title: unit.title,
      startWeek,
      endWeek,
      topics: unit.topics.map((topic) => {
        const hours = topicHours[topicIndex] ?? 1;
        topicIndex += 1;
        const subtopics = topic.subtopics.length ? ` (${topic.subtopics.join('; ')})` : '';
        return {
          id: newId(),
          name: `${topic.title}${subtopics}`,
          hours,
          method: 'LECTURE',
          courseOutcomeIds: [...importedOutcomeIds],
        };
      }),
    };
  });
  const coPoMappings = [...existing.coPoMappings];
  const existingMappingKeys = new Set(coPoMappings.map((mapping) => `${mapping.courseOutcomeId}:${mapping.programOutcomeId}`));
  const mappings = [
    ...syllabus.approvedMappings.map((mapping) => ({ ...mapping, correlation: mapping.correlation, source: mapping.source })),
    ...syllabus.suggestedMappings.map((mapping) => ({
      ...mapping,
      correlation: mapping.suggestedCorrelation,
      source: 'SYLLABUS_SUGGESTED',
    })),
  ];
  for (const mapping of mappings) {
    const courseOutcomeId = outcomeIdByCode.get(mapping.courseOutcomeCode.toUpperCase());
    const key = `${courseOutcomeId}:${mapping.programOutcomeId}`;
    if (courseOutcomeId && !existingMappingKeys.has(key)) {
      coPoMappings.push({
        courseOutcomeId,
        programOutcomeId: mapping.programOutcomeId,
        correlation: mapping.correlation,
        source: mapping.source,
      });
      existingMappingKeys.add(key);
    }
  }

  return {
    ...existing,
    courseObjective: existing.courseObjective.trim() ? existing.courseObjective : syllabus.objectives.join('\n'),
    theoryContactHours: existing.theoryContactHours,
    practicalContactHours: existing.practicalContactHours,
    courseOutcomes,
    units: existing.units.length ? existing.units : units,
    coPoMappings,
  };
}

function mapAssessmentMarks(assessments: Assessment[]): number[] {
  if (!assessments.length) return [];
  const total = assessments.reduce((sum, assessment) => sum + assessment.maxMarks, 0);
  if (!Number.isFinite(total) || total <= 0) return assessments.map(() => 0);
  if (Math.abs(total - standardAssessmentTotal) < 1e-9) return assessments.map((assessment) => assessment.maxMarks);

  const cents = standardAssessmentTotal * 100;
  const portions = assessments.map(({ maxMarks }, index) => {
    const exactCents = (maxMarks / total) * cents;
    const wholeCents = Math.floor(exactCents);
    return { index, cents: wholeCents, remainder: exactCents - wholeCents };
  });
  let remainingCents = cents - portions.reduce((sum, portion) => sum + portion.cents, 0);
  const order = [...portions].sort((left, right) => {
    const difference = right.remainder - left.remainder;
    return Math.abs(difference) < 1e-9 ? left.index - right.index : difference;
  });
  for (let index = 0; remainingCents > 0; index += 1, remainingCents -= 1) {
    order[index % order.length].cents += 1;
  }
  return portions.map((portion) => portion.cents / 100);
}

export const FacultySchemeListPage: React.FC = () => {
  const [schemes, setSchemes] = useState<Array<{ id: string; course: { code: string; title: string }; status: SchemeStatus; currentVersion: number; updatedAt: string }>>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    apiClient.get<{ items: typeof schemes }>('/schemes')
      .then((response) => setSchemes(response.data.items))
      .catch(() => setError('Your teaching schemes could not be loaded.'));
  }, []);

  return (
    <PageContainer title="My Teaching Schemes" subtitle="Create, edit, and track your course submissions">
      {error && <p role="alert" className="mb-4 text-sm text-rose-700">{error}</p>}
      <div className="mb-4 flex justify-end">
        <Link to="/faculty/schemes/new" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
          <Plus className="h-4 w-4" /> New teaching scheme
        </Link>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {schemes.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No schemes yet. Create one from an assigned course.</p>
        ) : schemes.map((scheme) => (
          <Link key={scheme.id} to={`/faculty/schemes/${scheme.id}`} className="flex items-center justify-between border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
            <div>
              <p className="font-semibold text-slate-900">{scheme.course.code} — {scheme.course.title}</p>
              <p className="mt-1 text-xs text-slate-500">Updated {new Date(scheme.updatedAt).toLocaleDateString()} · Version {scheme.currentVersion}</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{scheme.status.replace(/_/g, ' ')}</span>
          </Link>
        ))}
      </div>
    </PageContainer>
  );
};

export const TeachingSchemeFormPage: React.FC = () => {
  const { schemeId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isNew = !schemeId || schemeId === 'new';
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [scheme, setScheme] = useState<Scheme | null>(null);
  const [programOutcomes, setProgramOutcomes] = useState<ProgramOutcome[]>([]);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [content, setContent] = useState<SchemeContent>(emptyContent);
  const [teachingMethodologyForm, setTeachingMethodologyForm] = useState<Omit<TeachingMethodologyEntry, 'id'> & { id?: string } | null>(null);
  const [teachingMethodologyError, setTeachingMethodologyError] = useState('');
  const [subcomponentForm, setSubcomponentForm] = useState<AssessmentSubcomponentForm | null>(null);
  const [subcomponentError, setSubcomponentError] = useState('');
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [printAfterPreview, setPrintAfterPreview] = useState(false);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const previewObjectUrl = useRef<string | null>(null);
  const canEdit = isNew || scheme?.status === 'DRAFT' || scheme?.status === 'RETURNED_FOR_CORRECTION';

  useEffect(() => () => {
    if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
  }, []);

  useEffect(() => {
    const state = location.state as { prefillMessage?: string } | null;
    if (state?.prefillMessage) setInfo(state.prefillMessage);
  }, [location.state]);

  useEffect(() => {
    if (isNew) {
      apiClient.get<{ items: Assignment[] }>('/faculty/assignments')
        .then((response) => setAssignments(response.data.items))
        .catch(() => setError('Assigned courses could not be loaded.'));
      return;
    }
    if (!schemeId) return;
    let cancelled = false;
    const navigationMessage = (location.state as { prefillMessage?: string } | null)?.prefillMessage;
    const loadScheme = async () => {
      try {
        const [schemeResponse, commentResponse] = await Promise.all([
          apiClient.get<{ scheme: Scheme }>(`/schemes/${schemeId}`),
          apiClient.get<{ items: ReviewComment[] }>(`/schemes/${schemeId}/comments`),
        ]);
        if (cancelled) return;
        const current = schemeResponse.data.scheme;
        setScheme(current);
        setComments(commentResponse.data.items);
        let editableContent = schemeContentForEditor(current);

        try {
          const outcomes = await apiClient.get<{ items: ProgramOutcome[] }>('/program-outcomes', {
            params: { programId: current.course.programId, academicYear: current.course.academicYear },
          });
          if (!cancelled) setProgramOutcomes(outcomes.data.items);
        } catch {
          if (!cancelled) setError('Institution program outcomes could not be loaded. CO–PO fields may be incomplete.');
        }

        if ((current.status === 'DRAFT' || current.status === 'RETURNED_FOR_CORRECTION') && !current.assignmentId) {
          if (!cancelled) setInfo('This draft is not linked to a course assignment, so no syllabus was imported. Your saved content was preserved.');
        } else if (current.status === 'DRAFT' || current.status === 'RETURNED_FOR_CORRECTION') {
          try {
            const syllabusResponse = await apiClient.get<{ syllabus: SyllabusExtraction | null }>('/syllabus/latest', {
              params: { assignmentId: current.assignmentId },
            });
            const syllabus = syllabusResponse.data.syllabus;
            if (!syllabus) {
              if (!cancelled) setInfo('No extracted syllabus is linked to this subject, semester, and academic year. Your saved draft has been preserved.');
            } else if (!syllabus.courseCodeMatchesAssignment) {
              if (!cancelled) setInfo(`The syllabus course code ${syllabus.subjectCode ?? ''} does not match ${current.course.code}. Your saved draft has been preserved.`);
            } else {
              const mergedContent = syllabusPrefill(syllabus, current.course, editableContent);
              const hasNewSyllabusData = mergedContent.courseObjective !== editableContent.courseObjective
                || mergedContent.courseOutcomes.length !== editableContent.courseOutcomes.length
                || mergedContent.units.length !== editableContent.units.length
                || mergedContent.coPoMappings.length !== editableContent.coPoMappings.length;
              if (hasNewSyllabusData) {
                const importedMappingKeys = new Set(editableContent.coPoMappings.map((item) => `${item.courseOutcomeId}:${item.programOutcomeId}`));
                const importedMappings = mergedContent.coPoMappings.filter((item) => !importedMappingKeys.has(`${item.courseOutcomeId}:${item.programOutcomeId}`));
                const saved = await apiClient.patch<{ scheme: Scheme }>(`/schemes/${current.id}`, mergedContent);
                if (cancelled) return;
                setScheme(saved.data.scheme);
                editableContent = schemeContentForEditor(saved.data.scheme);
                const approvedCount = importedMappings.filter((item) => item.source === 'APPROVED_SCHEME').length;
                const suggestedCount = importedMappings.length - approvedCount;
                setInfo(`Syllabus data loaded for ${syllabus.subjectCode || current.course.code}${syllabus.subjectTitle ? ` — ${syllabus.subjectTitle}` : ''}. Added ${mergedContent.courseOutcomes.length - schemeContentForEditor(current).courseOutcomes.length} COs, ${mergedContent.units.length - schemeContentForEditor(current).units.length} units, ${approvedCount} approved mappings, and ${suggestedCount} suggested mappings. Existing draft fields were preserved.`);
                if (!syllabus.programOutcomes.length) {
                  setInfo((message) => `${message} No institutional POs are configured for this program and academic year.`);
                }
              } else if (!cancelled && !navigationMessage) {
                setInfo('Syllabus data is already present or there was no new extractable content. Your saved draft was preserved.');
              }
            }
          } catch (requestError: any) {
            if (!cancelled && !navigationMessage) {
              setInfo(`Could not load the linked syllabus; your saved draft was preserved. ${requestError.response?.data?.message || 'Check the syllabus document and try again.'}`);
            }
          }
        }
        if (!cancelled) setContent(editableContent);
      } catch {
        if (!cancelled) setError('The teaching scheme could not be loaded.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadScheme();
    return () => { cancelled = true; };
  }, [isNew, schemeId, location.state]);

  const mappedAssessmentMarks = useMemo(() => mapAssessmentMarks(content.assessments), [content.assessments]);
  const summary = useMemo(() => ({
    originalMarks: content.assessments.reduce((sum, assessment) => sum + Number(assessment.maxMarks || 0), 0),
    mappedMarks: mappedAssessmentMarks.reduce((sum, marks) => sum + marks, 0),
  }), [content, mappedAssessmentMarks]);
  const selectedAssignment = assignments.find((item) => item.assignmentId === assignmentId);

  const update = <K extends keyof SchemeContent>(key: K, value: SchemeContent[K]) => {
    setContent((current) => ({ ...current, [key]: value }));
  };
  const openTeachingMethodologyForm = (entry?: TeachingMethodologyEntry) => {
    setTeachingMethodologyError('');
    setTeachingMethodologyForm(entry
      ? { id: entry.id, methodology: entry.methodology, description: entry.description }
      : { methodology: '', description: '' });
  };
  const saveTeachingMethodology = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!teachingMethodologyForm) return;
    const methodology = teachingMethodologyForm.methodology.trim();
    const description = teachingMethodologyForm.description.trim();
    if (!methodology || !description) {
      setTeachingMethodologyError('Enter both a teaching methodology and its description.');
      return;
    }
    const entry: TeachingMethodologyEntry = {
      id: teachingMethodologyForm.id ?? newId(),
      methodology,
      description,
    };
    update('teachingMethodologies', teachingMethodologyForm.id
      ? content.teachingMethodologies.map((item) => item.id === teachingMethodologyForm.id ? entry : item)
      : [...content.teachingMethodologies, entry]);
    setTeachingMethodologyForm(null);
    setTeachingMethodologyError('');
  };
  const removeTeachingMethodology = (id: string) => {
    update('teachingMethodologies', content.teachingMethodologies.filter((item) => item.id !== id));
    if (teachingMethodologyForm?.id === id) {
      setTeachingMethodologyForm(null);
      setTeachingMethodologyError('');
    }
  };
  const openSubcomponentForm = (assessmentId: string, subcomponent?: AssessmentSubcomponent) => {
    setSubcomponentError('');
    setSubcomponentForm({
      assessmentId,
      ...(subcomponent ? { id: subcomponent.id } : {}),
      title: subcomponent?.title ?? '',
      description: subcomponent?.description ?? '',
      marks: subcomponent ? String(subcomponent.marks) : '',
    });
  };
  const saveSubcomponent = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!subcomponentForm) return;
    const marks = Number(subcomponentForm.marks);
    if (!subcomponentForm.title.trim() || !subcomponentForm.description.trim()
      || subcomponentForm.marks.trim() === '' || !Number.isFinite(marks) || marks < 0) {
      setSubcomponentError('Enter a title, description, and a valid non-negative marks value.');
      return;
    }
    const parentAssessment = content.assessments.find((assessment) => assessment.id === subcomponentForm.assessmentId);
    if (!parentAssessment) {
      setSubcomponentError('The parent assessment component is no longer available.');
      return;
    }
    const savedSubcomponent: AssessmentSubcomponent = {
      id: subcomponentForm.id ?? newId(),
      title: subcomponentForm.title.trim(),
      description: subcomponentForm.description.trim(),
      marks,
    };
    const nextSubcomponents = subcomponentForm.id
      ? parentAssessment.subcomponents.map((item) => item.id === subcomponentForm.id ? savedSubcomponent : item)
      : [...parentAssessment.subcomponents, savedSubcomponent];
    const nextTotal = nextSubcomponents.reduce((sum, item) => sum + item.marks, 0);
    if (!Number.isFinite(nextTotal) || nextTotal <= 0) {
      setSubcomponentError('Subcomponent marks must total more than zero for the parent assessment.');
      return;
    }
    setContent((current) => ({
      ...current,
      assessments: current.assessments.map((assessment) => {
        if (assessment.id !== subcomponentForm.assessmentId) return assessment;
        const subcomponents = nextSubcomponents;
        const totalMarks = subcomponents.reduce((sum, item) => sum + item.marks, 0);
        return { ...assessment, subcomponents, maxMarks: totalMarks };
      }),
    }));
    setSubcomponentForm(null);
    setSubcomponentError('');
  };
  const removeSubcomponent = (assessmentId: string, subcomponentId: string) => {
    const assessment = content.assessments.find((item) => item.id === assessmentId);
    if (!assessment) return;
    const subcomponents = assessment.subcomponents.filter((item) => item.id !== subcomponentId);
    const totalMarks = subcomponents.reduce((sum, item) => sum + item.marks, 0);
    if (subcomponents.length > 0 && totalMarks <= 0) {
      setError('At least one remaining subcomponent must allocate marks greater than zero.');
      return;
    }
    setError('');
    setContent((current) => ({
      ...current,
      assessments: current.assessments.map((item) => {
        if (item.id !== assessmentId) return item;
        return {
          ...item,
          subcomponents,
          ...(subcomponents.length ? { maxMarks: totalMarks } : {}),
        };
      }),
    }));
  };
  const setMapping = (courseOutcomeId: string, programOutcomeId: string, correlation: number) => {
    setContent((current) => ({
      ...current,
      coPoMappings: current.coPoMappings.some((item) => item.courseOutcomeId === courseOutcomeId && item.programOutcomeId === programOutcomeId)
        ? current.coPoMappings.map((item) =>
          item.courseOutcomeId === courseOutcomeId && item.programOutcomeId === programOutcomeId
            ? { ...item, correlation, source: 'FACULTY' }
            : item)
        : [...current.coPoMappings, { courseOutcomeId, programOutcomeId, correlation, source: 'FACULTY' }],
    }));
  };

  const createDraft = async () => {
    setError('');
    if (!assignmentId) {
      setError('Select an assigned course first.');
      return;
    }
    let createdScheme: Scheme;
    try {
      const response = await apiClient.post<{ scheme: Scheme }>('/schemes', { assignmentId });
      createdScheme = response.data.scheme;
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Draft could not be created.');
      return;
    }

    let prefillMessage = 'Draft created, but the latest syllabus could not be loaded.';
    try {
      const response = await apiClient.get<{ syllabus: SyllabusExtraction | null }>('/syllabus/latest', {
        params: { assignmentId },
      });
      const syllabus = response.data.syllabus;
      if (!syllabus) {
        prefillMessage = 'Draft created. No syllabus linked to this course and academic year was found; upload one in the Academic Document Library to use automatic prefill.';
      } else if (!syllabus.courseCodeMatchesAssignment) {
        prefillMessage = `Draft created, but the uploaded syllabus course code ${syllabus.subjectCode ?? ''} does not match ${createdScheme.course.code}. No syllabus details were imported.`;
      } else {
        const existingContent = schemeContentForEditor(createdScheme);
        const prefill = syllabusPrefill(syllabus, createdScheme.course, existingContent);
        const existingMappingKeys = new Set(existingContent.coPoMappings.map((item) => `${item.courseOutcomeId}:${item.programOutcomeId}`));
        const importedMappings = prefill.coPoMappings.filter((item) => !existingMappingKeys.has(`${item.courseOutcomeId}:${item.programOutcomeId}`));
        await apiClient.patch(`/schemes/${createdScheme.id}`, prefill);
        const approvedCount = importedMappings.filter((item) => item.source === 'APPROVED_SCHEME').length;
        const suggestedCount = importedMappings.length - approvedCount;
        prefillMessage = `Loaded ${prefill.courseOutcomes.length} COs from ${syllabus.subjectCode || createdScheme.course.code}${syllabus.subjectTitle ? ` — ${syllabus.subjectTitle}` : ''}. Added ${approvedCount} approved and ${suggestedCount} suggested CO–PO mappings. Review the imported data, complete teaching details, and add assessment components.${syllabus.programOutcomes.length ? '' : ' No institutional POs are configured for this program and academic year.'}`;
      }
    } catch (requestError: any) {
      prefillMessage = `Draft created, but syllabus details could not be imported: ${requestError.response?.data?.message || 'please verify the course-linked syllabus and try again.'}`;
    }
    setLoading(true);
    navigate(`/faculty/schemes/${createdScheme.id}/edit`, { replace: true, state: { prefillMessage } });
  };

  const save = async () => {
    if (!schemeId || !scheme) return false;
    if (subcomponentForm || teachingMethodologyForm) {
      setError('Save or cancel the open inline form before saving the draft.');
      return false;
    }
    setSaving(true);
    setError('');
    setInfo('');
    try {
      const response = await apiClient.patch<{ scheme: Scheme }>(`/schemes/${schemeId}`, {
        ...schemeContentForSave(content),
      });
      setScheme(response.data.scheme);
      setContent(schemeContentForEditor(response.data.scheme));
      setInfo('Draft saved.');
      return true;
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Draft could not be saved.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openPreview = async (printWhenReady = false) => {
    if (!schemeId || !scheme) return;
    setDocumentBusy(true);
    setError('');
    setPrintAfterPreview(printWhenReady);
    try {
      if (canEdit && !(await save())) return;
      const response = await apiClient.get<Blob>(`/schemes/${schemeId}/pdf`, {
        params: { disposition: 'inline' },
        responseType: 'blob',
      });
      if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
      const objectUrl = URL.createObjectURL(response.data);
      previewObjectUrl.current = objectUrl;
      setPreviewUrl(objectUrl);
      setInfo('Document preview generated from the latest saved scheme.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The document preview could not be generated.');
      setPrintAfterPreview(false);
    } finally {
      setDocumentBusy(false);
    }
  };

  const downloadPdf = async () => {
    if (!schemeId || !scheme) return;
    setDocumentBusy(true);
    setError('');
    try {
      if (canEdit && !(await save())) return;
      const response = await apiClient.get<Blob>(`/schemes/${schemeId}/pdf`, { responseType: 'blob' });
      const objectUrl = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${scheme.documentId ?? scheme.course.code}-teaching-scheme.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setInfo('PDF downloaded with today’s date.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The PDF could not be downloaded.');
    } finally {
      setDocumentBusy(false);
    }
  };

  const closePreview = () => {
    if (previewObjectUrl.current) URL.revokeObjectURL(previewObjectUrl.current);
    previewObjectUrl.current = null;
    setPreviewUrl(null);
    setPrintAfterPreview(false);
  };

  const uploadSchemeSignature = async (file?: File) => {
    if (!schemeId || !file) return;
    setError('');
    setInfo('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await apiClient.post<{ signature: SchemeSignature }>(
        `/schemes/${schemeId}/signatures/faculty`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setScheme((current) => current ? {
        ...current,
        signatures: [...(current.signatures ?? []).filter((signature) => signature.role !== 'FACULTY'), response.data.signature],
      } : current);
      setInfo('Faculty signature saved. The next preview or PDF download will include it.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The faculty signature could not be saved.');
    }
  };

  const submit = async () => {
    if (!schemeId) return;
    setSaving(true);
    setError('');
    setInfo('');
    try {
      await apiClient.patch(`/schemes/${schemeId}`, schemeContentForSave(content));
      const response = await apiClient.post<{ scheme: Scheme }>(`/schemes/${schemeId}/submit`);
      setScheme(response.data.scheme);
      setContent(schemeContentForEditor(response.data.scheme));
      setInfo('Teaching scheme submitted to your HOD.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.fieldErrors?.map((item: { message: string }) => item.message).join(' ') || requestError.response?.data?.message || 'Submission failed. Check required fields and totals.');
    } finally {
      setSaving(false);
    }
  };

  const uploadAttachment = async (file?: File) => {
    if (!schemeId || !file) return;
    setError('');
    setInfo('');
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await apiClient.post<{ attachment: { id: string; originalName: string; sizeBytes: number } }>(
        `/schemes/${schemeId}/attachments`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setScheme((current) => current ? { ...current, attachment: response.data.attachment } : current);
      setInfo('Supporting document uploaded.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Supporting document could not be uploaded.');
    }
  };

  if (loading) return <PageContainer title="Teaching Scheme"><p className="text-sm text-slate-500">Loading...</p></PageContainer>;
  if (isNew) {
    return (
      <PageContainer title="Create Teaching Scheme" subtitle="Start with a course assigned to you">
        {error && <p role="alert" className="mb-4 text-sm text-rose-700">{error}</p>}
        <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
          <label className={labelClass} htmlFor="assignment">Assigned course</label>
          <select id="assignment" className={inputClass} value={assignmentId} onChange={(event) => setAssignmentId(event.target.value)}>
            <option value="">Select a course</option>
            {assignments.map((item) => <option key={item.assignmentId} value={item.assignmentId}>{item.code} — {item.title} ({item.academicYear}, Semester {item.semester})</option>)}
          </select>
          {selectedAssignment && (
            <p role="status" className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              Department: <span className="font-semibold">{selectedAssignment.department.code} — {selectedAssignment.department.name}</span>
            </p>
          )}
          <button type="button" onClick={() => void createDraft()} className="mt-5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Create draft</button>
        </div>
      </PageContainer>
    );
  }
  if (!scheme) return <PageContainer title="Teaching Scheme"><p role="alert" className="text-sm text-rose-700">{error || 'Scheme not found.'}</p></PageContainer>;
  const facultySignature = scheme.signatures?.find((signature) => signature.role === 'FACULTY');

  return (
    <PageContainer
      title={`${scheme.course.code} — ${scheme.course.title}`}
      subtitle={`${scheme.course.department.code} — ${scheme.course.department.name} · ${scheme.course.program} · ${scheme.course.academicYear} · Semester ${scheme.course.semester} · ${scheme.status.replace(/_/g, ' ')}`}
      actions={(
        <div className="flex flex-wrap gap-2">
          {canEdit && <>
            <button type="button" disabled={saving || documentBusy} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"><Save className="h-4 w-4" /> Save draft</button>
            <button type="button" disabled={saving || documentBusy} onClick={() => void submit()} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"><Send className="h-4 w-4" /> Submit</button>
          </>}
          <button type="button" disabled={saving || documentBusy} onClick={() => void openPreview()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"><Eye className="h-4 w-4" /> Preview</button>
          <button type="button" disabled={saving || documentBusy} onClick={() => void openPreview(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"><Printer className="h-4 w-4" /> Print</button>
          <button type="button" disabled={saving || documentBusy} onClick={() => void downloadPdf()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"><Download className="h-4 w-4" /> Download PDF</button>
        </div>
      )}
    >
      {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {info && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{info}</p>}
      <div className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:grid-cols-4">
        <span>Credits: <b>{scheme.course.credits}</b></span>
        <span>L-T-P: <b>{scheme.course.lectureHours}-{scheme.course.tutorialHours}-{scheme.course.practicalHours}</b></span>
        <span>Standardized assessment total: <b>{standardAssessmentTotal}</b></span>
        <span>Version: <b>v{scheme.currentVersion || 'Draft'}</b></span>
      </div>
      <div className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Objective and contact hours</h2>
          <label className={`${labelClass} mt-4`}>Course objective</label>
          <textarea disabled={!canEdit} className={inputClass} rows={3} value={content.courseObjective} onChange={(event) => update('courseObjective', event.target.value)} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>Theory contact hours<input disabled={!canEdit} type="number" min="0" step="0.5" className={inputClass} value={content.theoryContactHours} onChange={(event) => update('theoryContactHours', Number(event.target.value))} /></label>
            <label className={labelClass}>Practical contact hours<input disabled={!canEdit} type="number" min="0" step="0.5" className={inputClass} value={content.practicalContactHours} onChange={(event) => update('practicalContactHours', Number(event.target.value))} /></label>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Course outcomes</h2><button disabled={!canEdit} type="button" onClick={() => update('courseOutcomes', [...content.courseOutcomes, { id: newId(), code: `CO${content.courseOutcomes.length + 1}`, description: '' }])} className="text-sm font-semibold text-brand-700">+ Add CO</button></div>
          <div className="space-y-3">
            {content.courseOutcomes.map((outcome, index) => <div key={outcome.id} className="grid gap-2 sm:grid-cols-[100px_1fr_180px]">
              <input disabled={!canEdit} aria-label={`Outcome ${index + 1} code`} className={inputClass} value={outcome.code} onChange={(event) => update('courseOutcomes', content.courseOutcomes.map((item) => item.id === outcome.id ? { ...item, code: event.target.value } : item))} />
              <input disabled={!canEdit} aria-label={`Outcome ${index + 1} description`} className={inputClass} placeholder="What will students be able to do?" value={outcome.description} onChange={(event) => update('courseOutcomes', content.courseOutcomes.map((item) => item.id === outcome.id ? { ...item, description: event.target.value } : item))} />
              <div className="flex gap-2"><select disabled={!canEdit} className={inputClass} value={outcome.bloomLevel ?? ''} onChange={(event) => {
                const bloomLevel = event.target.value || undefined;
                update('courseOutcomes', content.courseOutcomes.map((item) => item.id === outcome.id ? { ...item, bloomLevel } : item));
              }}><option value="">Bloom level</option>{bloomLevels.map((level) => <option key={level}>{level}</option>)}</select><button disabled={!canEdit} type="button" onClick={() => update('courseOutcomes', content.courseOutcomes.filter((item) => item.id !== outcome.id))} className="px-2 text-rose-600" aria-label="Remove outcome">×</button></div>
            </div>)}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Teaching Methodology</h2>
            <button disabled={!canEdit} type="button" onClick={() => openTeachingMethodologyForm()} className="text-sm font-semibold text-brand-700">+ Add methodology</button>
          </div>
          {content.teachingMethodologies.length === 0 && !teachingMethodologyForm && (
            <p className="text-sm text-slate-500">No teaching methodologies have been added.</p>
          )}
          {content.teachingMethodologies.length > 0 && (
            <div className="space-y-2">
              {content.teachingMethodologies.map((entry) => <article key={entry.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-slate-900">{entry.methodology}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{entry.description}</p>
                </div>
                {canEdit && <div className="flex gap-3 text-xs">
                  <button type="button" onClick={() => openTeachingMethodologyForm(entry)} className="font-semibold text-brand-700">Edit</button>
                  <button type="button" onClick={() => removeTeachingMethodology(entry.id)} className="font-semibold text-rose-600">Delete</button>
                </div>}
              </article>)}
            </div>
          )}
          {teachingMethodologyForm && (
            <form onSubmit={saveTeachingMethodology} className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <label className={labelClass}>Teaching Methodology
                <textarea required maxLength={300} disabled={!canEdit} rows={2} className={inputClass} value={teachingMethodologyForm.methodology} onChange={(event) => setTeachingMethodologyForm({ ...teachingMethodologyForm, methodology: event.target.value })} />
              </label>
              <label className={labelClass}>Description
                <textarea required maxLength={5000} disabled={!canEdit} rows={3} className={inputClass} value={teachingMethodologyForm.description} onChange={(event) => setTeachingMethodologyForm({ ...teachingMethodologyForm, description: event.target.value })} />
              </label>
              {teachingMethodologyError && <p role="alert" className="text-sm text-rose-700">{teachingMethodologyError}</p>}
              <div className="flex gap-2">
                <button disabled={!canEdit} type="submit" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Save</button>
                <button disabled={!canEdit} type="button" onClick={() => { setTeachingMethodologyForm(null); setTeachingMethodologyError(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">Cancel</button>
              </div>
            </form>
          )}
          <p className="mt-3 text-xs text-slate-500">Save the scheme draft to keep methodology changes.</p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Teaching and examination scheme</h2><button disabled={!canEdit} type="button" onClick={() => update('assessments', [...content.assessments, { id: newId(), title: '', componentType: 'IA', maxMarks: 1, unitIds: [], courseOutcomeIds: [], subcomponents: [] }])} className="text-sm font-semibold text-brand-700">+ Add component</button></div>
          <div className="space-y-3">{content.assessments.map((assessment, index) => <div key={assessment.id} className="grid gap-2 sm:grid-cols-[1fr_180px_100px_120px_140px]">
            <input disabled={!canEdit} className={inputClass} placeholder="Component (ESE, IA, CSE, Viva, Term Work)" value={assessment.componentType} onChange={(event) => update('assessments', content.assessments.map((item) => item.id === assessment.id ? { ...item, componentType: event.target.value } : item))} />
            <textarea disabled={!canEdit} rows={2} maxLength={300} className={inputClass} placeholder="Activities, number of tasks, marks per task, mapping details" aria-label="Evaluation pattern" value={assessment.title} onChange={(event) => update('assessments', content.assessments.map((item) => item.id === assessment.id ? { ...item, title: event.target.value } : item))} />
            <label className={labelClass}>Classification<select disabled={!canEdit} className={inputClass} value={assessment.classification ?? ''} onChange={(event) => {
              const value = event.target.value;
              const classification = value === 'E' || value === 'I' || value === 'P' ? value : undefined;
              update('assessments', content.assessments.map((item) => item.id === assessment.id ? { ...item, classification } : item));
            }}><option value="">Optional</option><option value="E">E — External</option><option value="I">I — Internal</option><option value="P">P — Practical</option></select></label>
            <label className={labelClass}>{assessment.subcomponents.length ? 'Original marks (calculated)' : 'Original marks'}<input required disabled={!canEdit || assessment.subcomponents.length > 0} className={inputClass} aria-label="Original maximum marks" type="number" min="0.01" step="0.01" value={assessment.maxMarks} onChange={(event) => update('assessments', content.assessments.map((item) => item.id === assessment.id ? { ...item, maxMarks: Number(event.target.value) } : item))} /></label>
            <p className="self-center text-sm text-slate-700">Mapped: <b>{(mappedAssessmentMarks[index] ?? 0).toFixed(2)}</b></p>
            <div className="sm:col-span-full flex flex-wrap gap-3 text-xs">
              {content.courseOutcomes.map((co) => <label key={co.id} className="inline-flex items-center gap-1"><input disabled={!canEdit} type="checkbox" checked={assessment.courseOutcomeIds.includes(co.id)} onChange={(event) => update('assessments', content.assessments.map((item) => item.id !== assessment.id ? item : { ...item, courseOutcomeIds: event.target.checked ? [...item.courseOutcomeIds, co.id] : item.courseOutcomeIds.filter((id) => id !== co.id) }))} />{co.code}</label>)}
              <button disabled={!canEdit} type="button" onClick={() => update('assessments', content.assessments.filter((item) => item.id !== assessment.id))} className="text-rose-600">Remove</button>
            </div>
            <div className="sm:col-span-full rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-800">{assessment.componentType || 'Assessment'} subcomponents</h3>
                <button disabled={!canEdit} type="button" aria-label={`Add subcomponent to ${assessment.componentType}`} onClick={() => openSubcomponentForm(assessment.id)} className="text-sm font-semibold text-brand-700">+ Add</button>
              </div>
              {assessment.subcomponents.length > 0 && (
                <div className="mt-2 space-y-2">
                  {assessment.subcomponents.map((subcomponent) => <div key={subcomponent.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md bg-white p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{subcomponent.title} <span className="font-normal text-slate-600">· {subcomponent.marks} marks</span></p>
                      <p className="mt-1 whitespace-pre-wrap text-slate-600">{subcomponent.description}</p>
                    </div>
                    {canEdit && <div className="flex gap-3 text-xs">
                      <button type="button" onClick={() => openSubcomponentForm(assessment.id, subcomponent)} className="font-semibold text-brand-700">Edit</button>
                      <button type="button" onClick={() => removeSubcomponent(assessment.id, subcomponent.id)} className="font-semibold text-rose-600">Delete</button>
                    </div>}
                  </div>)}
                </div>
              )}
              {subcomponentForm?.assessmentId === assessment.id && (
                <form onSubmit={saveSubcomponent} className="mt-3 grid gap-2 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_1.5fr_100px_auto_auto] sm:items-end">
                  <label className={labelClass}>Title<input required maxLength={300} disabled={!canEdit} className={inputClass} value={subcomponentForm.title} onChange={(event) => setSubcomponentForm({ ...subcomponentForm, title: event.target.value })} /></label>
                  <label className={labelClass}>Description<input required maxLength={5000} disabled={!canEdit} className={inputClass} value={subcomponentForm.description} onChange={(event) => setSubcomponentForm({ ...subcomponentForm, description: event.target.value })} /></label>
                  <label className={labelClass}>Marks<input required disabled={!canEdit} className={inputClass} type="number" min="0" step="0.01" value={subcomponentForm.marks} onChange={(event) => setSubcomponentForm({ ...subcomponentForm, marks: event.target.value })} /></label>
                  <button disabled={!canEdit} type="submit" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Save</button>
                  <button disabled={!canEdit} type="button" onClick={() => { setSubcomponentForm(null); setSubcomponentError(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">Cancel</button>
                  {subcomponentError && <p role="alert" className="text-sm text-rose-700 sm:col-span-full">{subcomponentError}</p>}
                </form>
              )}
              {assessment.subcomponents.length > 0 && <p className="mt-2 text-xs text-slate-600">Subcomponent total: <b>{assessment.subcomponents.reduce((sum, item) => sum + item.marks, 0).toFixed(2)}</b> marks</p>}
              <p className="mt-2 text-xs text-slate-500">Save the scheme draft to keep subcomponent changes.</p>
            </div>
          </div>)}</div>
          <div className="mt-4 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
            <p>Total original marks: <b>{summary.originalMarks.toFixed(2)}</b></p>
            <p>Standardized total: <b>{summary.mappedMarks.toFixed(2)} / {standardAssessmentTotal}</b></p>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-semibold text-slate-900">CO–PO / PSO mapping</h2>
          {programOutcomes.length === 0 ? <p className="text-sm text-slate-500">Program outcomes have not been configured for this program and academic year yet.</p> : (
            <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr><th className="p-2 text-left">CO</th>{programOutcomes.map((po) => <th key={po.id} title={po.description} className="p-2 text-center align-top"><span>{po.code}</span><p className="mt-1 max-w-40 text-left text-xs font-normal text-slate-500">{po.description}</p></th>)}</tr></thead><tbody>{content.courseOutcomes.map((co) => <tr key={co.id} className="border-t border-slate-100"><th className="p-2 text-left" title={co.description}>{co.code}</th>{programOutcomes.map((po) => {
              const mapping = content.coPoMappings.find((item) => item.courseOutcomeId === co.id && item.programOutcomeId === po.id);
              return <td key={po.id} className="p-2 text-center"><select disabled={!canEdit} aria-label={`${co.code} to ${po.code}`} className="rounded border border-slate-300 p-1" value={mapping?.correlation ?? 0} onChange={(event) => setMapping(co.id, po.id, Number(event.target.value))}>{[0, 1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}</select>{mapping?.source === 'APPROVED_SCHEME' && <span className="block text-[10px] text-emerald-700">approved</span>}{mapping?.source === 'SYLLABUS_SUGGESTED' && <span className="block text-[10px] text-amber-700">suggested</span>}</td>;
            })}</tr>)}</tbody></table><p className="mt-2 text-xs text-slate-500">0 = no mapping, 1 = slight, 2 = moderate, 3 = substantial. Review all prefilled values before submitting.</p></div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Books and supplementary resources</h2><button disabled={!canEdit} type="button" onClick={() => update('learningResources', [...content.learningResources, { id: newId(), resourceType: 'TEXTBOOK', title: '', authors: '', publisher: '', url: '' }])} className="text-sm font-semibold text-brand-700">+ Add resource</button></div>
          <div className="space-y-2">{content.learningResources.map((resource) => <div key={resource.id} className="grid gap-2 sm:grid-cols-[150px_1fr_1fr]">
            <select disabled={!canEdit} className={inputClass} value={resource.resourceType} onChange={(event) => update('learningResources', content.learningResources.map((item) => item.id !== resource.id ? item : { ...item, resourceType: event.target.value as Resource['resourceType'] }))}><option value="TEXTBOOK">Textbook</option><option value="REFERENCE">Reference</option><option value="SUPPLEMENTARY">Supplementary</option></select>
            <input disabled={!canEdit} className={inputClass} placeholder="Title" value={resource.title} onChange={(event) => update('learningResources', content.learningResources.map((item) => item.id === resource.id ? { ...item, title: event.target.value } : item))} />
            <input disabled={!canEdit} className={inputClass} placeholder="Author(s) / URL" value={resource.authors || resource.url} onChange={(event) => update('learningResources', content.learningResources.map((item) => item.id === resource.id ? { ...item, authors: event.target.value } : item))} />
            <button disabled={!canEdit} type="button" onClick={() => update('learningResources', content.learningResources.filter((item) => item.id !== resource.id))} className="text-left text-xs text-rose-600">Remove resource</button>
          </div>)}</div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Summary and HOD remarks</h2>
          <div className="mt-3 text-sm"><p>Assessment: <b>{summary.originalMarks.toFixed(2)} original → {summary.mappedMarks.toFixed(2)} / {standardAssessmentTotal} marks</b></p></div>
          {canEdit && <label className={`${labelClass} mt-4`}>Note to HOD<textarea className={inputClass} rows={2} value={content.notesToHod} onChange={(event) => update('notesToHod', event.target.value)} /></label>}
          <div className="mt-4 space-y-2">{comments.map((comment) => <article key={comment.id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-semibold text-amber-900">{comment.action} · {comment.author.fullName} · v{comment.versionNumber}</p><p className="mt-1 text-amber-900">{comment.comment}</p><p className="mt-1 text-xs text-amber-700">{new Date(comment.createdAt).toLocaleString()}</p></article>)}</div>
          {comments.length === 0 && <p className="mt-3 text-sm text-slate-500">No HOD remarks yet.</p>}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Supporting document</h2>
          <p className="mt-1 text-xs text-slate-500">Upload one PDF or DOCX file, up to 10 MiB. It is stored privately and delivered only through authenticated access.</p>
          {scheme.attachment && <p className="mt-2 text-sm text-slate-700">Current file: <b>{scheme.attachment.originalName}</b> ({Math.ceil(scheme.attachment.sizeBytes / 1024)} KB)</p>}
          {canEdit && <input className="mt-3 block text-sm" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => void uploadAttachment(event.target.files?.[0])} />}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Faculty digital signature</h2>
          <p className="mt-1 text-xs text-slate-500">Upload a PNG or JPEG image (up to 2 MiB) to include it in previews and PDFs. This is a visual signature, not a certificate-based digital signature.</p>
          {facultySignature ? (
            <p className="mt-2 text-sm text-emerald-700">Signature on file for {facultySignature.signerName} · {new Date(facultySignature.signedAt).toLocaleDateString()}</p>
          ) : <p className="mt-2 text-sm text-slate-600">No faculty signature uploaded.</p>}
          <input className="mt-3 block text-sm" type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" onChange={(event) => {
            void uploadSchemeSignature(event.target.files?.[0]);
            event.currentTarget.value = '';
          }} />
        </section>
      </div>
      {previewUrl && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Teaching scheme preview">
        <div className="flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="font-semibold text-slate-900">Teaching Scheme Preview</h2>
            <button type="button" onClick={closePreview} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Close preview"><X className="h-5 w-5" /></button>
          </div>
          <iframe
            ref={previewFrame}
            title="Teaching scheme PDF preview"
            src={previewUrl}
            className="min-h-0 flex-1"
            onLoad={() => {
              if (printAfterPreview) {
                setPrintAfterPreview(false);
                window.setTimeout(() => previewFrame.current?.contentWindow?.print(), 100);
              }
            }}
          />
        </div>
      </div>}
    </PageContainer>
  );
};
