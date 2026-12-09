import React, { useEffect, useState } from 'react';
import { PageContainer } from '../../components/layout/PageContainer.js';
import { useAuth } from '../../context/AuthContext.js';
import { apiClient } from '../../services/api.client.js';

interface Department { id: string; name: string; code: string; hodId?: string | null; hod?: { id: string; fullName: string; email: string } | null }
interface Program { id: string; code: string; name: string; degreeLevel: string; departmentId: string }
interface Course {
  id: string; code: string; title: string; departmentId: string; programId: string; academicYear: string;
  semester: number; credits: number; lectureHours: number; tutorialHours: number; practicalHours: number;
  plannedHours: number; totalAssessmentMarks: number; weekCount: number; prerequisites?: string;
  theoryContactHours: number; practicalContactHours: number;
}
interface ProgramOutcome { id: string; programId: string; academicYear: string; code: string; description: string; outcomeType: string }
interface Student { id: string; fullName: string; email: string }
interface Faculty { id: string; fullName: string; email: string }
interface Semester { id: string; academicYear: string; semesterNumber: number; isActive: boolean }
interface Enrollment { id: string; studentId: string; courseId: string; semesterId: string; academicYear: string }
interface Assignment { id: string; facultyId: string; courseId: string; semesterId: string; academicYear: string }
type Tab = 'programs' | 'courses' | 'outcomes' | 'assignments' | 'enrollments';

const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const emptyCourse = (departmentId: string): Omit<Course, 'id'> => ({
  code: '', title: '', departmentId, programId: '', academicYear: '2026-2027', semester: 1, credits: 0,
  lectureHours: 0, tutorialHours: 0, practicalHours: 0, plannedHours: 0, totalAssessmentMarks: 100,
  weekCount: 15, prerequisites: '', theoryContactHours: 0, practicalContactHours: 0,
});

export const AcademicSetupPage: React.FC = () => {
  const { user } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentId, setDepartmentId] = useState(user?.role === 'FACULTY' && user.isHod ? user.departmentId ?? '' : '');
  const [programs, setPrograms] = useState<Program[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [outcomes, setOutcomes] = useState<ProgramOutcome[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [selectedHodId, setSelectedHodId] = useState('');
  const [savingHod, setSavingHod] = useState(false);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [tab, setTab] = useState<Tab>('programs');
  const [editingId, setEditingId] = useState('');
  const [programForm, setProgramForm] = useState({ code: '', name: '', degreeLevel: 'UG' });
  const [courseForm, setCourseForm] = useState<Omit<Course, 'id'>>(emptyCourse(''));
  const [outcomeForm, setOutcomeForm] = useState({ code: '', description: '', outcomeType: 'PO', academicYear: '2026-2027' });
  const [enrollmentForm, setEnrollmentForm] = useState({ studentId: '', courseId: '', semesterId: '', academicYear: '2026-2027' });
  const [assignmentForm, setAssignmentForm] = useState({ facultyId: '', courseId: '', semesterId: '', academicYear: '2026-2027' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async (targetDepartment: string) => {
    if (!targetDepartment) return;
    setError('');
    try {
      const [programResponse, courseResponse] = await Promise.all([
        apiClient.get<{ items: Program[] }>('/admin/programs', { params: { departmentId: targetDepartment } }),
        apiClient.get<{ items: Course[] }>('/admin/courses', { params: { departmentId: targetDepartment } }),
      ]);
      setPrograms(programResponse.data.items);
      setCourses(courseResponse.data.items);
      const nextProgramId = selectedProgramId && programResponse.data.items.some((item) => item.id === selectedProgramId)
        ? selectedProgramId
        : programResponse.data.items[0]?.id ?? '';
      setSelectedProgramId(nextProgramId);
      if (nextProgramId) {
        const outcomeResponse = await apiClient.get<{ items: ProgramOutcome[] }>('/admin/program-outcomes', {
          params: { programId: nextProgramId, academicYear: outcomeForm.academicYear },
        });
        setOutcomes(outcomeResponse.data.items);
      } else {
        setOutcomes([]);
      }
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Academic setup could not be loaded.');
    }
  };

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
    }
  }, [user]);
  useEffect(() => {
    const department = departments.find((item) => item.id === departmentId);
    setSelectedHodId(department?.hodId ?? '');
  }, [departments, departmentId]);
  useEffect(() => {
    if (user?.role !== 'ADMIN' || !departmentId) return;
    apiClient.get<{ items: Faculty[] }>('/department-faculty', { params: { departmentId } })
      .then((response) => setFaculty(response.data.items))
      .catch((requestError: any) => setError(requestError.response?.data?.message || 'Department faculty could not be loaded.'));
  }, [departmentId, user?.role]);
  useEffect(() => { void load(departmentId); }, [departmentId]);
  useEffect(() => {
    if (!selectedProgramId || !departmentId) return;
    apiClient.get<{ items: ProgramOutcome[] }>('/admin/program-outcomes', {
      params: { programId: selectedProgramId, academicYear: outcomeForm.academicYear },
    }).then((response) => setOutcomes(response.data.items))
      .catch(() => setError('Program outcomes could not be loaded.'));
  }, [selectedProgramId, outcomeForm.academicYear]);
  useEffect(() => {
    if ((tab !== 'enrollments' && tab !== 'assignments') || !departmentId) return;
    Promise.all([
      apiClient.get<{ items: Student[] }>('/students', { params: { departmentId } }),
      apiClient.get<{ items: Faculty[] }>('/department-faculty', { params: { departmentId } }),
      apiClient.get<{ items: Semester[] }>('/academic-semesters'),
      apiClient.get<{ items: Enrollment[] }>('/admin/enrollments', { params: { departmentId } }),
      apiClient.get<{ items: Assignment[] }>('/admin/assignments', { params: { departmentId } }),
    ]).then(([studentResponse, facultyResponse, semesterResponse, enrollmentResponse, assignmentResponse]) => {
      setStudents(studentResponse.data.items);
      setFaculty(facultyResponse.data.items);
      setSemesters(semesterResponse.data.items);
      setEnrollments(enrollmentResponse.data.items);
      setAssignments(assignmentResponse.data.items);
    }).catch((requestError: any) => setError(requestError.response?.data?.message || 'Student course enrollments could not be loaded.'));
  }, [tab, departmentId]);

  const resetForms = () => {
    setEditingId('');
    setProgramForm({ code: '', name: '', degreeLevel: 'UG' });
    setCourseForm(emptyCourse(departmentId));
    setOutcomeForm((current) => ({ code: '', description: '', outcomeType: 'PO', academicYear: current.academicYear }));
    setEnrollmentForm({ studentId: '', courseId: '', semesterId: '', academicYear: '2026-2027' });
    setAssignmentForm({ facultyId: '', courseId: '', semesterId: '', academicYear: '2026-2027' });
  };
  const reportMutation = async (action: () => Promise<unknown>) => {
    setError('');
    setMessage('');
    try {
      await action();
      resetForms();
      await load(departmentId);
      setMessage('Academic record saved.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The academic record could not be saved.');
    }
  };

  const saveProgram = () => reportMutation(() => editingId
    ? apiClient.patch(`/admin/programs/${editingId}`, { ...programForm, departmentId })
    : apiClient.post('/admin/programs', { ...programForm, departmentId }));
  const saveCourse = () => reportMutation(() => editingId
    ? apiClient.patch(`/admin/courses/${editingId}`, { ...courseForm, departmentId })
    : apiClient.post('/admin/courses', { ...courseForm, departmentId }));
  const saveOutcome = () => reportMutation(() => editingId
    ? apiClient.patch(`/admin/program-outcomes/${editingId}`, { ...outcomeForm, programId: selectedProgramId })
    : apiClient.post('/admin/program-outcomes', { ...outcomeForm, programId: selectedProgramId }));
  const saveEnrollment = () => reportMutation(() => editingId
    ? apiClient.patch(`/admin/enrollments/${editingId}`, enrollmentForm)
    : apiClient.post('/admin/enrollments', enrollmentForm));
  const saveAssignment = () => reportMutation(() => editingId
    ? apiClient.patch(`/admin/assignments/${editingId}`, assignmentForm)
    : apiClient.post('/admin/assignments', assignmentForm));
  const saveDepartmentHod = async () => {
    if (!departmentId) return;
    setSavingHod(true);
    setError('');
    setMessage('');
    try {
      const response = await apiClient.patch<{ department: Department }>(`/admin/departments/${departmentId}`, {
        hodId: selectedHodId || null,
      });
      setDepartments((current) => current.map((item) => item.id === departmentId ? response.data.department : item));
      setMessage(selectedHodId ? 'Department head assignment saved.' : 'Department head assignment cleared.');
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'The department head assignment could not be saved.');
    } finally {
      setSavingHod(false);
    }
  };
  const remove = (resource: string, id: string) => {
    if (!window.confirm('Delete this academic record? Referenced records may be protected.')) return;
    void reportMutation(() => apiClient.delete(`/admin/${resource}/${id}`));
  };

  const startEditProgram = (program: Program) => {
    setTab('programs'); setEditingId(program.id);
    setProgramForm({ code: program.code, name: program.name, degreeLevel: program.degreeLevel });
  };
  const startEditCourse = (course: Course) => {
    setTab('courses'); setEditingId(course.id);
    const { id: _id, ...form } = course;
    setCourseForm(form);
  };
  const startEditOutcome = (outcome: ProgramOutcome) => {
    setTab('outcomes'); setEditingId(outcome.id);
    setOutcomeForm({ code: outcome.code, description: outcome.description, outcomeType: outcome.outcomeType, academicYear: outcome.academicYear });
  };

  return (
    <PageContainer title="Academic Setup" subtitle={user?.role === 'FACULTY' && user.isHod ? 'Manage academic records within your department' : 'Manage programs, courses, and outcome frameworks'}>
      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
      {user?.role === 'ADMIN' && <>
        <label className="mb-4 block max-w-lg text-xs font-semibold text-slate-700">Department
          <select className={fieldClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>{departments.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select>
        </label>
        {departmentId && <section className="mb-5 max-w-lg rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Department Head</h2>
          <p className="mt-1 text-sm text-slate-500">Assign department head permissions to a faculty member. Their account role remains Faculty.</p>
          <select className={fieldClass} value={selectedHodId} onChange={(event) => setSelectedHodId(event.target.value)}>
            <option value="">No department head assigned</option>
            {faculty.map((member) => <option key={member.id} value={member.id}>{member.fullName} — {member.email}</option>)}
          </select>
          <button type="button" disabled={savingHod} onClick={() => void saveDepartmentHod()} className="mt-3 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {savingHod ? 'Saving…' : 'Save department head'}
          </button>
        </section>}
      </>}
      <div className="mb-4 flex flex-wrap gap-2">
        {(['programs', 'courses', 'outcomes', 'assignments', 'enrollments'] as const).map((value) => <button key={value} type="button" onClick={() => { resetForms(); setTab(value); }} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === value ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}>{value === 'outcomes' ? 'PO / PSO Framework' : value[0].toUpperCase() + value.slice(1)}</button>)}
      </div>

      {tab === 'programs' && <section className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Programs</h2>
          {programs.map((program) => <div key={program.id} className="flex items-center justify-between border-t border-slate-100 py-3 text-sm"><span><b>{program.code}</b> — {program.name} ({program.degreeLevel})</span><span className="flex gap-2"><button onClick={() => startEditProgram(program)} className="text-brand-700">Edit</button><button onClick={() => remove('programs', program.id)} className="text-rose-700">Delete</button></span></div>)}
          {!programs.length && <p className="text-sm text-slate-500">No programs configured.</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">{editingId ? 'Edit program' : 'Add program'}</h2>
          <label className="mt-3 block text-xs font-semibold">Code<input className={fieldClass} value={programForm.code} onChange={(event) => setProgramForm({ ...programForm, code: event.target.value })} /></label>
          <label className="mt-3 block text-xs font-semibold">Name<input className={fieldClass} value={programForm.name} onChange={(event) => setProgramForm({ ...programForm, name: event.target.value })} /></label>
          <label className="mt-3 block text-xs font-semibold">Level<select className={fieldClass} value={programForm.degreeLevel} onChange={(event) => setProgramForm({ ...programForm, degreeLevel: event.target.value })}><option>UG</option><option>PG</option><option>DIPLOMA</option></select></label>
          <button onClick={() => void saveProgram()} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{editingId ? 'Update program' : 'Create program'}</button>
        </div>
      </section>}

      {tab === 'courses' && <section className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 font-semibold">Courses</h2>
          {courses.map((course) => <div key={course.id} className="flex items-center justify-between border-t border-slate-100 py-3 text-sm"><span><b>{course.code}</b> — {course.title} · {course.academicYear}</span><span className="flex gap-2"><button onClick={() => startEditCourse(course)} className="text-brand-700">Edit</button><button onClick={() => remove('courses', course.id)} className="text-rose-700">Delete</button></span></div>)}
          {!courses.length && <p className="text-sm text-slate-500">No courses configured.</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">{editingId ? 'Edit course' : 'Add course'}</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <label className="text-xs font-semibold">Program<select className={fieldClass} value={courseForm.programId} onChange={(event) => setCourseForm({ ...courseForm, programId: event.target.value })}><option value="">Select</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.code}</option>)}</select></label>
            <label className="text-xs font-semibold">Course code<input className={fieldClass} value={courseForm.code} onChange={(event) => setCourseForm({ ...courseForm, code: event.target.value })} /></label>
            <label className="text-xs font-semibold">Title<input className={fieldClass} value={courseForm.title} onChange={(event) => setCourseForm({ ...courseForm, title: event.target.value })} /></label>
            <label className="text-xs font-semibold">Academic year<input className={fieldClass} value={courseForm.academicYear} onChange={(event) => setCourseForm({ ...courseForm, academicYear: event.target.value })} /></label>
            <label className="text-xs font-semibold">Semester<input className={fieldClass} type="number" min="1" value={courseForm.semester} onChange={(event) => setCourseForm({ ...courseForm, semester: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Credits<input className={fieldClass} type="number" min="0" step="0.5" value={courseForm.credits} onChange={(event) => setCourseForm({ ...courseForm, credits: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">L-T-P hours<input className={fieldClass} placeholder="Lecture hours" type="number" min="0" value={courseForm.lectureHours} onChange={(event) => setCourseForm({ ...courseForm, lectureHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Tutorial hours<input className={fieldClass} type="number" min="0" value={courseForm.tutorialHours} onChange={(event) => setCourseForm({ ...courseForm, tutorialHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Practical hours per week<input className={fieldClass} type="number" min="0" value={courseForm.practicalHours} onChange={(event) => setCourseForm({ ...courseForm, practicalHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Theory contact hours / semester<input className={fieldClass} type="number" min="0" value={courseForm.theoryContactHours} onChange={(event) => setCourseForm({ ...courseForm, theoryContactHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Practical contact hours / semester<input className={fieldClass} type="number" min="0" value={courseForm.practicalContactHours} onChange={(event) => setCourseForm({ ...courseForm, practicalContactHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Planned theory hours<input className={fieldClass} type="number" min="0" value={courseForm.plannedHours} onChange={(event) => setCourseForm({ ...courseForm, plannedHours: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Total marks<input className={fieldClass} type="number" min="0" value={courseForm.totalAssessmentMarks} onChange={(event) => setCourseForm({ ...courseForm, totalAssessmentMarks: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Teaching weeks<input className={fieldClass} type="number" min="1" value={courseForm.weekCount} onChange={(event) => setCourseForm({ ...courseForm, weekCount: Number(event.target.value) })} /></label>
            <label className="text-xs font-semibold">Prerequisites<textarea className={fieldClass} value={courseForm.prerequisites ?? ''} onChange={(event) => setCourseForm({ ...courseForm, prerequisites: event.target.value })} /></label>
          </div>
          <button onClick={() => void saveCourse()} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{editingId ? 'Update course' : 'Create course'}</button>
        </div>
      </section>}

      {tab === 'outcomes' && <section className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">PO / PSO outcomes</h2><select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={selectedProgramId} onChange={(event) => setSelectedProgramId(event.target.value)}>{programs.map((program) => <option key={program.id} value={program.id}>{program.code}</option>)}</select></div>
          {outcomes.map((outcome) => <div key={outcome.id} className="flex items-start justify-between gap-3 border-t border-slate-100 py-3 text-sm"><span><b>{outcome.code} ({outcome.outcomeType})</b> — {outcome.description}</span><span className="flex shrink-0 gap-2"><button onClick={() => startEditOutcome(outcome)} className="text-brand-700">Edit</button><button onClick={() => remove('program-outcomes', outcome.id)} className="text-rose-700">Delete</button></span></div>)}
          {!outcomes.length && <p className="text-sm text-slate-500">Configure program outcomes to enable the CO–PO matrix in teaching schemes.</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">{editingId ? 'Edit outcome' : 'Add outcome'}</h2>
          <label className="mt-3 block text-xs font-semibold">Academic year<input className={fieldClass} value={outcomeForm.academicYear} onChange={(event) => setOutcomeForm({ ...outcomeForm, academicYear: event.target.value })} /></label>
          <label className="mt-3 block text-xs font-semibold">Code<input className={fieldClass} placeholder="PO1 / PSO1" value={outcomeForm.code} onChange={(event) => setOutcomeForm({ ...outcomeForm, code: event.target.value })} /></label>
          <label className="mt-3 block text-xs font-semibold">Type<select className={fieldClass} value={outcomeForm.outcomeType} onChange={(event) => setOutcomeForm({ ...outcomeForm, outcomeType: event.target.value })}><option>PO</option><option>PSO</option></select></label>
          <label className="mt-3 block text-xs font-semibold">Description<textarea className={fieldClass} rows={4} value={outcomeForm.description} onChange={(event) => setOutcomeForm({ ...outcomeForm, description: event.target.value })} /></label>
          <button disabled={!selectedProgramId} onClick={() => void saveOutcome()} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{editingId ? 'Update outcome' : 'Create outcome'}</button>
        </div>
      </section>}

      {tab === 'enrollments' && <section className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 font-semibold">Student course enrollments</h2>
          {enrollments.map((enrollment) => {
            const student = students.find((item) => item.id === enrollment.studentId);
            const course = courses.find((item) => item.id === enrollment.courseId);
            const semester = semesters.find((item) => item.id === enrollment.semesterId);
            return <div key={enrollment.id} className="flex items-center justify-between border-t border-slate-100 py-3 text-sm"><span><b>{student?.fullName ?? 'Student'}</b> · {course?.code ?? 'Course'} · {enrollment.academicYear} / Sem {semester?.semesterNumber ?? '—'}</span><span className="flex gap-2"><button onClick={() => { setEditingId(enrollment.id); setEnrollmentForm({ studentId: enrollment.studentId, courseId: enrollment.courseId, semesterId: enrollment.semesterId, academicYear: enrollment.academicYear }); }} className="text-brand-700">Edit</button><button onClick={() => remove('enrollments', enrollment.id)} className="text-rose-700">Delete</button></span></div>;
          })}
          {!enrollments.length && <p className="text-sm text-slate-500">No student course enrollments configured.</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">{editingId ? 'Edit enrollment' : 'Enroll student in a course'}</h2>
          <label className="mt-3 block text-xs font-semibold">Student<select className={fieldClass} value={enrollmentForm.studentId} onChange={(event) => setEnrollmentForm({ ...enrollmentForm, studentId: event.target.value })}><option value="">Select</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} — {student.email}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Course<select className={fieldClass} value={enrollmentForm.courseId} onChange={(event) => setEnrollmentForm({ ...enrollmentForm, courseId: event.target.value })}><option value="">Select</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.code} — {course.title}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Semester<select className={fieldClass} value={enrollmentForm.semesterId} onChange={(event) => { const semester = semesters.find((item) => item.id === event.target.value); setEnrollmentForm({ ...enrollmentForm, semesterId: event.target.value, academicYear: semester?.academicYear ?? enrollmentForm.academicYear }); }}><option value="">Select</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.academicYear} · Semester {semester.semesterNumber}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Academic year<input className={fieldClass} value={enrollmentForm.academicYear} onChange={(event) => setEnrollmentForm({ ...enrollmentForm, academicYear: event.target.value })} /></label>
          <button onClick={() => void saveEnrollment()} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{editingId ? 'Update enrollment' : 'Create enrollment'}</button>
        </div>
      </section>}

      {tab === 'assignments' && <section className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 font-semibold">Faculty course assignments</h2>
          {assignments.map((assignment) => {
            const member = faculty.find((item) => item.id === assignment.facultyId);
            const course = courses.find((item) => item.id === assignment.courseId);
            const semester = semesters.find((item) => item.id === assignment.semesterId);
            return <div key={assignment.id} className="flex items-center justify-between border-t border-slate-100 py-3 text-sm"><span><b>{member?.fullName ?? 'Faculty'}</b> · {course?.code ?? 'Course'} · {assignment.academicYear} / Sem {semester?.semesterNumber ?? '—'}</span><span className="flex gap-2"><button onClick={() => { setEditingId(assignment.id); setAssignmentForm({ facultyId: assignment.facultyId, courseId: assignment.courseId, semesterId: assignment.semesterId, academicYear: assignment.academicYear }); }} className="text-brand-700">Edit</button><button onClick={() => remove('assignments', assignment.id)} className="text-rose-700">Delete</button></span></div>;
          })}
          {!assignments.length && <p className="text-sm text-slate-500">No faculty course assignments configured.</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">{editingId ? 'Edit assignment' : 'Assign course to faculty'}</h2>
          <label className="mt-3 block text-xs font-semibold">Faculty<select className={fieldClass} value={assignmentForm.facultyId} onChange={(event) => setAssignmentForm({ ...assignmentForm, facultyId: event.target.value })}><option value="">Select</option>{faculty.map((member) => <option key={member.id} value={member.id}>{member.fullName} — {member.email}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Course<select className={fieldClass} value={assignmentForm.courseId} onChange={(event) => setAssignmentForm({ ...assignmentForm, courseId: event.target.value })}><option value="">Select</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.code} — {course.title}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Semester<select className={fieldClass} value={assignmentForm.semesterId} onChange={(event) => { const semester = semesters.find((item) => item.id === event.target.value); setAssignmentForm({ ...assignmentForm, semesterId: event.target.value, academicYear: semester?.academicYear ?? assignmentForm.academicYear }); }}><option value="">Select</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.academicYear} · Semester {semester.semesterNumber}</option>)}</select></label>
          <label className="mt-3 block text-xs font-semibold">Academic year<input className={fieldClass} value={assignmentForm.academicYear} onChange={(event) => setAssignmentForm({ ...assignmentForm, academicYear: event.target.value })} /></label>
          <button onClick={() => void saveAssignment()} className="mt-4 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">{editingId ? 'Update assignment' : 'Create assignment'}</button>
        </div>
      </section>}
    </PageContainer>
  );
};
