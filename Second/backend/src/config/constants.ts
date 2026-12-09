export const ROLES = {
  ADMIN: 'ADMIN',
  FACULTY: 'FACULTY',
  STUDENT: 'STUDENT',
} as const;

export type Role = typeof ROLES[keyof typeof ROLES];

export const SCHEME_STATUS = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  RETURNED_FOR_CORRECTION: 'RETURNED_FOR_CORRECTION',
  APPROVED: 'APPROVED',
} as const;

export type SchemeStatus = typeof SCHEME_STATUS[keyof typeof SCHEME_STATUS];

export const AUDIT_ACTIONS = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  SUBMIT: 'SUBMIT',
  OPEN_REVIEW: 'OPEN_REVIEW',
  RETURN: 'RETURN',
  APPROVE: 'APPROVE',
  DELETE: 'DELETE',
  EXPORT_PDF: 'EXPORT_PDF',
} as const;
