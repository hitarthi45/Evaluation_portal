import React, { useEffect, useState } from 'react';
import { Download, FileUp, Trash2 } from 'lucide-react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { useAuth } from '../../context/AuthContext.js';
import { apiClient } from '../../services/api.client.js';

interface DocumentRow {
  id: string;
  departmentId: string;
  programId?: string | null;
  courseId?: string | null;
  academicYear: string;
  documentType: string;
  title: string;
  originalName: string;
  sizeBytes: number;
  isPublished: boolean;
  createdAt: string;
  department: { code: string; name: string };
  program?: { code: string; name: string } | null;
  course?: { code: string; title: string } | null;
  semester?: { semesterNumber: number } | null;
}
interface Assignment {
  assignmentId: string;
  id: string;
  programId: string;
  semesterId: string;
  code: string;
  title: string;
  academicYear: string;
  semester: number;
}
interface Department { id: string; code: string; name: string }
interface Program { id: string; code: string; name: string }
interface Course { id: string; code: string; title: string }
interface SyllabusExtraction {
  subjectCode: string | null;
  subjectTitle: string | null;
  objectives: string[];
  course: { id: string; code: string; title: string };
  courseCodeMatchesAssignment: boolean;
  courseOutcomes: Array<{ code: string; description: string; source: 'DOCUMENT' | 'SUGGESTED'; official: false }>;
  units: Array<{ number: number; title: string; topics: Array<{ title: string; subtopics: string[] }> }>;
  suggestedMappings: Array<{
    courseOutcomeCode: string;
    programOutcomeCode: string;
    score: number;
    suggestedCorrelation: number;
    source: 'SUGGESTED';
    official: false;
  }>;
}

export const DocumentLibraryPage: React.FC = () => {
  const { user } = useAuth();
  const canUpload = user?.role !== 'STUDENT';
  const canManage = user?.role === 'ADMIN' || (user?.role === 'FACULTY' && user.isHod === true);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departmentId, setDepartmentId] = useState(user?.role === 'FACULTY' && user.isHod ? user.departmentId ?? '' : '');
  const [programId, setProgramId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [documentType, setDocumentType] = useState('SYLLABUS');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [extraction, setExtraction] = useState<SyllabusExtraction | null>(null);

  const loadDocuments = async () => {
    try {
      const response = await apiClient.get<{ items: DocumentRow[] }>('/documents');
      setDocuments(response.data.items);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Documents could not be loaded.');
    }
  };
  useEffect(() => { void loadDocuments(); }, []);

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      apiClient.get<{ items: Department[] }>('/admin/departments')
        .then((response) => {
          setDepartments(response.data.items);
          if (response.data.items.length) setDepartmentId((current) => current || response.data.items[0].id);
        })
        .catch(() => setError('Departments could not be loaded.'));
    } else if (user?.role === 'FACULTY' && user.isHod && user.departmentId) {
      setDepartmentId(user.departmentId);
    } else if (user?.role === 'FACULTY' && !user.isHod) {
      apiClient.get<{ items: Assignment[] }>('/faculty/assignments')
        .then((response) => setAssignments(response.data.items))
        .catch(() => setError('Assigned courses could not be loaded.'));
    }
  }, [user]);

  useEffect(() => {
    if (!departmentId || (user?.role === 'FACULTY' && !user.isHod)) return;
    Promise.all([
      apiClient.get<{ items: Program[] }>('/admin/programs', { params: { departmentId } }),
      apiClient.get<{ items: Course[] }>('/admin/courses', { params: { departmentId } }),
    ]).then(([programResponse, courseResponse]) => {
      setPrograms(programResponse.data.items);
      setCourses(courseResponse.data.items);
    }).catch(() => setError('Academic folders could not be loaded.'));
  }, [departmentId, user?.role]);

  const download = async (document: DocumentRow) => {
    try {
      const response = await apiClient.get(`/documents/${document.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = document.originalName;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('This document could not be downloaded.');
    }
  };

  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !title.trim()) {
      setError('Enter a document title and choose a PDF or DOCX file.');
      return;
    }
    const assignment = assignments.find((item) => item.id === courseId);
    const year = assignment?.academicYear ?? academicYear;
    const query = {
      ...(user?.role === 'FACULTY' ? {} : { departmentId }),
      ...(programId ? { programId } : {}),
      ...(courseId ? { courseId } : {}),
      ...(assignment ? { programId: assignment.programId, semesterId: assignment.semesterId } : {}),
      academicYear: year,
      documentType,
      title: title.trim(),
    };
    const data = new FormData();
    data.append('file', file);
    setBusy(true);
    setError('');
    setMessage('');
    setExtraction(null);
    try {
      const uploadResponse = await apiClient.post<{ document: { id: string } }>('/documents', data, { params: query, headers: { 'Content-Type': 'multipart/form-data' } });
      setTitle('');
      setFile(null);
      setMessage(user?.role === 'FACULTY' && !user.isHod ? 'Document uploaded for HOD review.' : 'Document uploaded and published.');
      await loadDocuments();
      if (user?.role === 'FACULTY' && documentType === 'SYLLABUS') {
        const selectedAssignment = assignments.find((item) => item.id === courseId);
        if (selectedAssignment) {
          try {
            const response = await apiClient.post<{ syllabus: SyllabusExtraction }>(
              '/syllabus/extract',
              null,
              {
                params: { assignmentId: selectedAssignment.assignmentId, documentId: uploadResponse.data.document.id },
              },
            );
            setExtraction(response.data.syllabus);
            setMessage('Syllabus uploaded and extracted details saved to this course document. Review the results below; suggestions are not official outcomes.');
          } catch (requestError: any) {
            setError(`The syllabus was uploaded, but extraction failed: ${requestError.response?.data?.message || 'The document could not be analyzed.'}`);
          }
        }
      }
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The document could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  const publish = async (document: DocumentRow) => {
    try {
      await apiClient.patch(`/documents/${document.id}`, { isPublished: !document.isPublished });
      await loadDocuments();
      setMessage(document.isPublished ? 'Document unpublished.' : 'Document published to eligible students.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Document status could not be updated.');
    }
  };

  const remove = async (document: DocumentRow) => {
    if (!window.confirm(`Delete "${document.title}"?`)) return;
    try {
      await apiClient.delete(`/documents/${document.id}`);
      await loadDocuments();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Document could not be deleted.');
    }
  };

  return (
    <PageContainer title="Academic Document Library" subtitle="Browse and store syllabi, reports, and course documents by academic scope">
      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
      {canUpload && <form onSubmit={upload} className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Upload document</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {user?.role === 'ADMIN' && <label className="text-xs font-semibold">Department<select className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>{departments.map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}</select></label>}
          {user?.role === 'FACULTY' && !user.isHod ? <label className="text-xs font-semibold">Assigned course<select required className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={courseId} onChange={(event) => { setCourseId(event.target.value); const selected = assignments.find((item) => item.id === event.target.value); if (selected) setAcademicYear(selected.academicYear); }}><option value="">Select</option>{assignments.map((item) => <option key={item.assignmentId} value={item.id}>{item.code} — {item.title} ({item.academicYear})</option>)}</select></label> : <>
            <label className="text-xs font-semibold">Program folder<select className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={programId} onChange={(event) => setProgramId(event.target.value)}><option value="">Department level</option>{programs.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></label>
            <label className="text-xs font-semibold">Course folder<select className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Program / department level</option>{courses.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.title}</option>)}</select></label>
          </>}
          <label className="text-xs font-semibold">Academic year<input className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} /></label>
          <label className="text-xs font-semibold">Document type<select className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={documentType} onChange={(event) => setDocumentType(event.target.value)}><option value="SYLLABUS">Syllabus</option><option value="REPORT">Report</option><option value="OTHER">Other</option></select></label>
          <label className="text-xs font-semibold">Document title<input required className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label className="text-xs font-semibold">PDF or DOCX (max 10 MiB)<input required type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="mt-1 block w-full text-sm" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
        </div>
        <button disabled={busy} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><FileUp className="h-4 w-4" /> Upload</button>
      </form>}
      {extraction && <section aria-labelledby="syllabus-extraction-heading" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 id="syllabus-extraction-heading" className="font-semibold text-slate-900">Syllabus extraction — faculty review required</h2>
        <p className="mt-1 text-sm text-slate-700">
          Matched course: <b>{extraction.course.code} — {extraction.course.title}</b>
          {extraction.subjectCode && <> · Document code: <b>{extraction.subjectCode}</b></>}
          {extraction.subjectTitle && <> · {extraction.subjectTitle}</>}
        </p>
        {!extraction.courseCodeMatchesAssignment && <p role="alert" className="mt-2 text-sm font-medium text-rose-700">The course code in the syllabus does not match the selected assignment. Verify the course before using these results.</p>}
        <p className="mt-3 text-xs text-amber-900">Extracted content and CO–PO matches are suggestions. When you create a teaching scheme for this course, these details will be prefilled for your review; they are not official until you review and submit the scheme.</p>
        {extraction.objectives.length > 0 && <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-800">Objectives</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{extraction.objectives.map((objective, index) => <li key={`${index}-${objective}`}>{objective}</li>)}</ul>
        </div>}
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-800">Course outcomes</h3>
          {extraction.courseOutcomes.length
            ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{extraction.courseOutcomes.map((outcome) => <li key={outcome.code}><b>{outcome.code}</b> — {outcome.description} <span className="text-xs text-amber-800">{outcome.source === 'SUGGESTED' ? '(suggested; not official)' : '(extracted; review before use)'}</span></li>)}</ul>
            : <p className="mt-1 text-sm text-slate-500">No course outcomes or suggestions could be generated from the document.</p>}
        </div>
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-800">Units, topics, and subtopics</h3>
          {extraction.units.length
            ? <div className="mt-1 space-y-2 text-sm text-slate-700">{extraction.units.map((unit) => <div key={unit.number}><b>Unit {unit.number}: {unit.title}</b>{unit.topics.length > 0 && <ul className="list-disc pl-5">{unit.topics.map((topic, index) => <li key={`${unit.number}-${index}-${topic.title}`}>{topic.title}{topic.subtopics.length > 0 && <ul className="list-[circle] pl-5">{topic.subtopics.map((subtopic, subIndex) => <li key={`${index}-${subIndex}-${subtopic}`}>{subtopic}</li>)}</ul>}</li>)}</ul>}</div>)}</div>
            : <p className="mt-1 text-sm text-slate-500">No unit headings were recognized.</p>}
        </div>
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-800">Suggested CO–PO matches</h3>
          {extraction.suggestedMappings.length
            ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{extraction.suggestedMappings.map((mapping) => <li key={`${mapping.courseOutcomeCode}-${mapping.programOutcomeCode}`}><b>{mapping.courseOutcomeCode} → {mapping.programOutcomeCode}</b> · suggested correlation {mapping.suggestedCorrelation}/3 · keyword score {mapping.score}</li>)}</ul>
            : <p className="mt-1 text-sm text-slate-500">No likely matches found in the program outcomes configured for this course and academic year.</p>}
        </div>
      </section>}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-800">Documents · Academic year / program / course folders</div>
        {documents.length === 0 ? <p className="p-6 text-sm text-slate-500">No documents are available in your access scope.</p> : documents.map((document) => <article key={document.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 last:border-0">
          <div><p className="font-semibold text-slate-900">{document.title}</p><p className="mt-1 text-xs text-slate-500">{[document.department.code, document.program?.code, document.semester ? `Semester ${document.semester.semesterNumber}` : null, document.course?.code, document.academicYear, document.documentType].filter(Boolean).join(' / ')}</p><p className="mt-1 text-xs text-slate-500">{document.originalName} · {Math.ceil(document.sizeBytes / 1024)} KB · {document.isPublished ? 'Published final document' : 'Awaiting HOD / Admin publication'}</p></div>
          <div className="flex items-center gap-3"><button type="button" onClick={() => void download(document)} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Download className="h-4 w-4" /> Download</button>{canManage && <><button type="button" onClick={() => void publish(document)} className="text-sm text-amber-700">{document.isPublished ? 'Unpublish' : 'Publish'}</button><button type="button" onClick={() => void remove(document)} className="text-rose-700" aria-label="Delete document"><Trash2 className="h-4 w-4" /></button></>}</div>
        </article>)}
      </div>
    </PageContainer>
  );
};
