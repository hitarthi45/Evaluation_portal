# Evaluation Portal API

The normative API contract is [openapi.yaml](./openapi.yaml) (OpenAPI 3.1). The
base path is `/api/v1`. JSON is UTF-8. All dates and timestamps are RFC 3339;
timestamps are UTC. Successful JSON responses use the named response objects
in the contract (for example, `{ "scheme": ... }`); errors use the common
`{ "code", "message", "fieldErrors"? }` shape.

## Authentication and authorization

- `POST /auth/login` accepts email and password and returns a JWT access token
  plus the server-resolved user. Send it as `Authorization: Bearer <token>`.
- Use `GET /auth/me` as the authoritative source for the user's role and
  department. Account roles are `ADMIN`, `FACULTY`, and `STUDENT`; department
  head access is represented separately by `isHod` and derived from the
  department's assigned faculty member. Role is never derived by the client
  from JWT claims.
- `POST /auth/logout` revokes the presented token. A `401` on an authenticated
  request means the token is missing, expired, invalid, or revoked.
- Login is rate-limited. Passwords are never returned by any endpoint.
- Authorization is enforced on every request: faculty reads/writes are owner
  scoped; faculty assigned as department head can review schemes and manage
  department-scoped academic records; admin endpoints require `ADMIN`. A
  caller-supplied filter cannot widen that scope.
- Out-of-scope resources return `404` to avoid confirming their existence.
  Authenticated role/scope failures on role-restricted endpoints return `403`.

## Scheme lifecycle

| Transition | Action | Authorization and requirements |
|---|---|---|
| none → `DRAFT` | `POST /schemes` | Faculty; assignment belongs to caller |
| `DRAFT` → `SUBMITTED` | `POST /schemes/{schemeId}/submit` | Owner; server validation passes; creates v1 |
| `RETURNED_FOR_CORRECTION` → `SUBMITTED` | Same submit endpoint | Owner; server validation passes; creates next immutable version |
| `SUBMITTED` → `UNDER_REVIEW` | `POST /schemes/{schemeId}/start-review` | HOD in the scheme department; explicit action |
| `UNDER_REVIEW` → `RETURNED_FOR_CORRECTION` | `POST /schemes/{schemeId}/return` | HOD in department; comment contains non-whitespace |
| `UNDER_REVIEW` → `APPROVED` | `POST /schemes/{schemeId}/approve` | HOD in department; optional comment |

Reading a scheme never changes its status. Every illegal transition returns
`409` (`INVALID_STATUS_TRANSITION`). Once approved, a scheme is immutable:
draft updates and attachment mutations return `409` (`SCHEME_LOCKED`). The
server's `isLocked` value and the status are authoritative.

Each successful submit/resubmit snapshots all scheme content. Snapshots are
immutable and numbered sequentially beginning at v1. The editable returned
scheme content remains separate from the prior submitted snapshot until the
next submit. Approval, return, and submission create audit entries; submit,
return, and approve also create notifications for the relevant recipient.

## Validation and form payloads

`PATCH /schemes/{schemeId}` is partial. Unspecified fields remain unchanged;
each supplied collection replaces that entire collection. The server owns
nested item IDs. Include returned IDs when updating existing collection items;
omit IDs for new items. Use those IDs for references such as topic-to-CO and
assessment-to-unit links.

`GET /schemes/{schemeId}/validation` evaluates the persisted draft. Its result
is authoritative; submit is enabled only when `isValid` is true. Failed
blocking rules make `isValid` false; warnings do not prevent submission.
Hours comparisons use decimal-safe arithmetic and a documented tolerance
of 0.01 hours (see [ASSUMPTIONS.md](./ASSUMPTIONS.md)).

| Rule code | Severity | Meaning |
|---|---|---|
| `HOURS_MISMATCH` | BLOCKING | Topic hours do not equal the course's planned hours |
| `MARKS_MISMATCH` | BLOCKING | Normalized assessment marks do not total 100 |
| `UNIT_WITHOUT_COURSE_OUTCOME` | BLOCKING | A unit has no topic mapped to a course outcome |
| `COURSE_OUTCOME_NOT_COVERED` | WARNING | A course outcome is not referenced by any topic |
| `UNIT_NOT_ASSESSED` | WARNING | A unit is not included in any assessment |
| `INVALID_WEEK_RANGE` | BLOCKING | A unit's week range is invalid or exceeds the course week count |

`ValidationRuleResult.fieldPath` identifies the relevant field in the scheme
payload where possible. Field-level request errors use `fieldErrors`, with
stable machine-readable `code` and displayable `message`.

Assessment `maxMarks` values are the original marks entered by faculty.
`normalizedMarks` is computed and stored separately by the server; clients must
not send or overwrite it. Positive component marks are proportionally mapped
to a standardized total of 100, with two-decimal allocation that preserves an
exact total. A plan already totaling 100 retains its original component marks.
Both values are returned and included in submitted scheme snapshots. The
optional `classification` field accepts `E` (External), `I` (Internal), or
`P` (Practical); `title` contains the component's evaluation pattern and is
included in the consolidated assessment chart in approved scheme PDFs.
Approved PDFs show the dynamic assessment chart at the end of the document.
Legacy topic, experiment, and Bloom-distribution data remains stored but is no
longer required in the teaching-scheme workflow or included in that PDF.

## Pagination, search, and sorting

All paginated collection endpoints use `page` (one-based, default `1`) and
`pageSize` (default `20`, range `1..100`) and return `pagination` with
`page`, `pageSize`, `totalItems`, and `totalPages`.

The common query parameter names are:

- `search`: case-insensitive substring search, maximum 200 characters.
- `sortBy`: a resource-specific allow-listed field, not arbitrary SQL or model
  property input.
- `sortOrder`: `asc` or `desc` (default `desc`).
- `status`: repeatable scheme status filter, e.g.
  `?status=SUBMITTED&status=UNDER_REVIEW`.
- `academicYear`: `YYYY-YYYY`.
- `semester`: positive semester number.
- Audit filters: `actorId`, `action`, `entityType`, `entityId`, inclusive
  `from` and `to` RFC 3339 timestamps.

Sort allow-lists: schemes (`updatedAt`, `createdAt`, `academicYear`, `status`,
`facultyName`); users (`fullName`, `email`, `role`, `createdAt`); faculty
assignments (`academicYear`, `semester`, `courseCode`); departments (`code`,
`name`); programs (`code`, `name`, `degreeLevel`); semesters
(`academicYear`, `semester`); courses (`code`, `title`, `academicYear`,
`semester`, `program`); admin assignments (`academicYear`, `facultyName`,
`courseCode`); notifications and audit logs (`createdAt`). Unknown sort fields
are rejected with `422`.

## Attachments and downloads

An upload must have both an allowed filename extension and content type:
`.pdf` with `application/pdf`, or `.docx` with
`application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
Maximum file size is 10 MiB (10,485,760 bytes). The server validates the
received content, sanitizes the stored filename, and never uses a client
filename as a storage path. Invalid type returns `415`; oversize returns
`413`. Only the faculty owner may upload, replace, or delete an attachment,
and only while the scheme is editable. Authorized readers download through
the authenticated API; the service does not expose storage paths.

`GET /schemes/{schemeId}/pdf` generates an `application/pdf` document from the
latest saved draft for its faculty owner, same-department HOD, or Admin.
Submitted and approved schemes use their current immutable version snapshot.
Students remain limited to approved, locked schemes. Pass
`disposition=inline` to preview the PDF in a browser; omit it to download.
Each generated document displays the current generation date as `DD/MM/YYYY`.

Faculty owners may add or replace their signature on their scheme at any
workflow stage. The department's assigned HOD may add or replace an HOD
signature only after approval. Use
`POST /schemes/{schemeId}/signatures/faculty` or
`POST /schemes/{schemeId}/signatures/hod`. Upload a PNG or JPEG image up to
2 MiB in the multipart `file` field. Images are stored privately and embedded
only in an authorized scheme PDF. These are visual signatures, not
certificate-based cryptographic signatures.

## Academic setup and student access

- `ADMIN` manages institute-wide programs, courses, faculty assignments,
  program outcomes, student enrollments, users, and semesters.
- `HOD` can perform academic setup CRUD only within the HOD's department,
  including program outcomes and student enrollments. Department scope comes
  from the authenticated account and cannot be widened with query parameters.
- `GET /academic-semesters`, `GET /students`, and `GET /department-faculty`
  provide scoped lookup data. `GET
  /program-outcomes?programId={uuid}&academicYear=YYYY-YYYY` is also
  available to assigned faculty, the owning-department HOD, and Admin.
- `STUDENT` can read only approved schemes and published library documents
  covered by an exact course/semester/year enrollment. Version history, diffs,
  comments, draft forms, and review actions are not available to students.
- Scheme content is submitted through `PATCH /schemes/{schemeId}`. Its
  structured collections are persisted relationally. Topic, assessment, and
  experiment CO references must belong to that scheme; CO–PO links must use
  program outcomes configured for the scheme's program and academic year.

## Academic document library

- `GET /documents` returns documents visible to the authenticated role and
  accepts `documentType`, `academicYear`, `courseId`, and `programId` filters.
- `POST /documents` accepts multipart form data. Metadata is supplied as query
  parameters: `academicYear`, `documentType` (`SYLLABUS`, `REPORT`, `OTHER`),
  `title`, and optional department/program/course/semester IDs; the upload
  field contains the PDF or DOCX file.
- `PATCH /documents/{documentId}` updates a title/type and, for Admin or HOD,
  publication status. `DELETE /documents/{documentId}` removes a document
  (Admin or same-department HOD).
- `GET /documents/{documentId}/download` authorizes and streams the file.
  Students see published files only when their enrollment matches the
  document's academic-year and scope.
- `GET /syllabus/latest?assignmentId={uuid}` returns extracted details and
  institution-defined POs, approved mappings from the latest approved scheme
  for that course/semester/year, and suggestions from the latest syllabus
  linked to that exact subject and academic scope. The parsed document
  extraction is stored on the `AcademicDocument` row. Older syllabus rows with
  no saved extraction are parsed once on first access and then cached. New
  teaching-scheme drafts and empty sections in editable existing drafts are
  populated from this result without replacing non-empty faculty content.
- `POST /syllabus/extract?assignmentId={uuid}` accepts a faculty-owned course
  assignment and a PDF or DOCX file in the multipart `file` field. It extracts
  subject details, objectives, outcomes, and unit/topic/subtopic text. When
  course outcomes are absent, it returns clearly labeled suggested outcomes.
  CO–PO candidates use keyword overlap against program outcomes for the
  assignment's academic year. Pass the uploaded `documentId` query parameter
  to save the extracted payload against that exact course, semester, and
  academic-year document. Without a document ID the endpoint remains a
  review-only preview. Extracted or suggested mappings are not treated as
  approved; approved values are copied only from an already approved scheme.
  Text-based documents are supported; scanned PDFs require OCR and return
  `NO_READABLE_TEXT`.

## Admin and audit behavior

Admin-only `/admin/*` endpoints require `ADMIN`; department academic CRUD
allows `ADMIN` and `HOD`, with HOD operations restricted to their department.
CRUD mutations write an audit entry containing the actor, action, entity,
timestamp, and before/after JSON where applicable. Audit writes are part of
the mutation's success contract; a mutation must not be reported as successful
if its required audit write fails.
Every scheme status change is also audited. Audit entries are append-only and
the audit-log endpoint is read-only.

Academic and user deletions that would break existing references return `409`.
The exact user-retention behavior is called out in [GAPS.md](./GAPS.md).

## HTTP status and error codes

| HTTP | Use |
|---|---|
| `400` | Malformed request or invalid required comment |
| `401` | Missing/invalid/expired/revoked access token or bad login |
| `403` | Authenticated but role-restricted |
| `404` | Missing resource or resource outside caller's permitted scope |
| `409` | Illegal transition, approved lock, duplicate, or referenced deletion |
| `413` | Attachment exceeds 10 MiB |
| `415` | Attachment type/extension mismatch or unsupported type |
| `422` | Input validation or failed server-side scheme validation |
| `429` | Login rate limit exceeded |

The error object is `{ "code": string, "message": string, "fieldErrors"?: [] }`.
Each field error contains `field`, `code`, and `message`. No endpoint returns
successful status for a failed operation.
