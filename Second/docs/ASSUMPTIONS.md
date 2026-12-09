# Assumptions

Decisions made to make the Phase 0 contract concrete and subsequent
implementation decisions.

1. The attached Phase 0 brief supersedes conflicting behavior in earlier
   workspace documentation. In particular, reading a submitted scheme does
   not start review, and a return comment is valid if it contains any
   non-whitespace character (there is no five-character minimum).
2. The public API base path is `/api/v1`, served locally at
   `http://localhost:3000`.
3. IDs are UUIDs; server timestamps are UTC RFC 3339; academic years use
   `YYYY-YYYY`.
4. A draft can be created from an assignment alone; content is added using
   partial updates. First successful submission creates version v1.
5. Course facts displayed on a scheme are the facts associated with the
   selected assignment when the scheme is created. The exact persistence
   strategy for historical course facts requires confirmation.
6. Faculty-entered component `maxMarks` values remain the original marks.
   The server stores proportional `normalizedMarks` separately, targets a
   standardized total of 100, and validates the normalized total. The
   administrator-configured course total remains course metadata.
7. Scheme hours must match the course's planned hours within a tolerance of
   0.01 hours to avoid binary floating-point artifacts.
8. The teaching-method vocabulary is `LECTURE`, `DISCUSSION`,
   `DEMONSTRATION`, `PRACTICAL`, `GROUP_WORK`, `PROJECT_BASED`,
   `FLIPPED_CLASSROOM`, `CASE_STUDY`, and `OTHER`.
9. Pagination defaults to page 1 and 20 records, with a maximum page size of
   100. Search is case-insensitive substring matching.
10. Login returns a bearer JWT. Logout revokes its token identifier until
    expiry; role and department authorization always use the current
    server-side user record. Account roles are ADMIN, FACULTY, and STUDENT;
    department-head permissions derive from the faculty member assigned to
    the department.
11. Notifications are generated for submission/resubmission to the
    department HOD and for return/approval to the faculty owner.
12. HOD dashboard "pending" means `SUBMITTED` plus `UNDER_REVIEW`;
    faculty-wise pending counts use the same definition.
13. Comments in the scheme comment thread are review action comments (return
    and optional approval), associated with the version under review.
14. Attachment limit "10 MB" is interpreted as 10 MiB, exactly
    10,485,760 bytes.
15. A scheme has at most one current supporting attachment; upload creates
    or replaces that one attachment. A submitted snapshot records its
    attachment metadata, while binary replacement is allowed only on an
    editable scheme.
16. The diff endpoint compares semantic fields and keyed collection items;
    reordering a collection alone is not considered a change.
17. Admin deletes are rejected with `409` when referenced. User records
    participating in audit/history are deactivated rather than physically
    erased; this needs product confirmation.
18. ADMIN may read schemes across departments, including their versions,
    comments, attachments, and approved PDFs. The brief does not explicitly
    define admin scheme-read access.
19. Resources outside a caller's ownership/department scope return `404`;
    role-level route denials return `403`.
20. `STUDENT` is a read-only role. Exact course/semester/year enrollment is
    required for approved scheme access; library documents additionally must
    be published and match the enrollment's academic-year scope.
21. HOD academic-setup CRUD is department-scoped. HODs may review and remark
    on faculty schemes but cannot edit scheme content.
22. CO–PO mappings reference program outcomes configured for the scheme's
    program and academic year. Topic, assessment, and experiment mappings
    reference course outcomes belonging to the same scheme.
