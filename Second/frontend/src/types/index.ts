export type Role = 'ADMIN' | 'FACULTY' | 'STUDENT';

export type SchemeStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'RETURNED_FOR_CORRECTION'
  | 'APPROVED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isHod?: boolean;
  departmentId?: string | null;
  department?: {
    id: string;
    name: string;
    code: string;
  } | null;
  createdAt?: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  hodId?: string | null;
  hod?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  _count?: {
    members?: number;
    courses?: number;
  };
}

export interface Program {
  id: string;
  name: string;
  code: string;
  degreeLevel: string;
  departmentId: string;
  department?: Department;
}

export interface Semester {
  id: string;
  academicYear: string;
  semesterNumber: number;
  term: 'ODD' | 'EVEN';
  isActive: boolean;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  departmentId: string;
  department?: Department;
  programId: string;
  program?: Program;
  semesterNumber: number;
  courseType: 'CORE' | 'ELECTIVE' | 'LAB';
  lectureHours: number;
  tutorialHours: number;
  practicalHours: number;
  credits: number;
  totalTeachingHours: number;
}

export interface CourseOutcome {
  id?: string;
  code: string; // CO1, CO2...
  description: string;
  bloomLevel?: string;
  orderIndex?: number;
}

export interface UnitTopic {
  id?: string;
  title: string;
  plannedHours: number;
  teachingMethod: string;
  linkedCOs: string[];
  orderIndex?: number;
}

export interface SchemeUnit {
  id?: string;
  unitNumber: number;
  title: string;
  plannedStartWeek: number;
  plannedEndWeek: number;
  referenceMaterial?: string;
  topics: UnitTopic[];
}

export interface AssessmentComponent {
  id?: string;
  componentType: string;
  title: string;
  classification?: 'E' | 'I' | 'P';
  /** Original component maximum marks entered by faculty. */
  maxMarks: number;
  /** Server-calculated proportional share of the standardized 100-mark total. */
  normalizedMarks?: number;
  coveredUnits: number[];
}

export interface TeachingMethodologyEntry {
  id: string;
  methodology: string;
  description: string;
}

export interface TeachingScheme {
  id: string;
  documentId?: string | null;
  courseId: string;
  course?: Course;
  facultyId: string;
  faculty?: User;
  semesterId: string;
  semester?: Semester;
  academicYear: string;
  status: SchemeStatus;
  currentVersion: number;
  lectureHours: number;
  tutorialHours: number;
  practicalHours: number;
  credits: number;
  totalPlannedHours: number;
  totalAssessmentMarks: number;
  textbooks: string[];
  referenceBooks: string[];
  notesToHod?: string | null;
  supportingFilePath?: string | null;
  supportingFileName?: string | null;
  approvedById?: string | null;
  approvedBy?: User | null;
  approvedAt?: string | null;
  approvalComments?: string | null;
  isLocked: boolean;
  courseOutcomes?: CourseOutcome[];
  units?: SchemeUnit[];
  teachingMethodologies?: TeachingMethodologyEntry[];
  assessmentPlan?: AssessmentComponent[];
  versions?: SchemeVersion[];
  workflowComments?: WorkflowComment[];
  createdAt: string;
  updatedAt: string;
}

export interface SchemeVersion {
  id: string;
  teachingSchemeId: string;
  versionNumber: number;
  snapshotData: string;
  submittedById: string;
  submittedBy?: User;
  submittedAt: string;
  hodComments?: string | null;
  statusAtSnapshot: string;
}

export interface WorkflowComment {
  id: string;
  teachingSchemeId: string;
  authorId: string;
  author?: User;
  authorRole: string;
  action: string;
  commentText: string;
  versionNumber: number;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  linkUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}
