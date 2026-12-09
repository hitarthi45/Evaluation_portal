# Product and contract gaps

Open decisions not specified by the Phase 0 brief. The API contract is explicit
where necessary to describe a usable interface; these items should be settled
before the corresponding behavior is implemented.

1. **Course facts and historical data:** The brief requires scheme course facts
   (academic year, program, semester, credits, L-T-P, planned hours, weeks),
   but does not define whether edits to a course/assignment affect existing
   drafts or historical scheme views.
2. **Assessment total:** The brief requires `MARKS_MISMATCH` but does not state
   where the expected total is configured. The contract provisionally adds
   `totalAssessmentMarks` to the admin-managed course record.
3. **Teaching methods:** No canonical method values or display labels are
   supplied. The contract currently uses the enum documented in
   [ASSUMPTIONS.md](./ASSUMPTIONS.md).
4. **User lifecycle:** The product asks for user CRUD but does not say whether
   deletion is hard delete, soft delete/deactivation, or restricted for users
   referenced by audit history.
5. **Account provisioning:** The policy for temporary passwords, password
   reset, and whether an administrator may set a user's password is not
   defined. The contract provisionally requires a temporary password at
   creation.
6. **Access-token policy:** Token lifetime and revocation implementation are
   unspecified. The contract requires an expiry and a logout revocation
   behavior but does not set a duration.
7. **Version timing:** The brief says every resubmission creates a new
   immutable version but does not explicitly say whether the first version is
   created at draft creation or first submission. The contract chooses first
   submission.
8. **Attachment/version relationship:** It is unspecified whether prior
   versions must retain downloadable historical attachment binaries or only
   attachment metadata.
9. **Dashboard date scope:** The HOD dashboard accepts academic-year and
   semester filters in the contract; the brief does not specify default
   periods or whether totals are lifetime or period-scoped.
10. **Comment visibility/retention:** The brief requires comments per scheme
    and version but does not define whether faculty-entered "notes to HOD"
    are comments or whether comments can be edited/deleted. The contract
    treats notes as scheme content and review decisions as comments.
11. **PDF format and document identity:** Required PDF content, branding,
    document ID format, and whether approval creates a permanent document ID
    are not defined.
12. **Academic-resource deletion:** Dependency behavior for programs,
    semesters, courses, and assignments is unspecified. The contract rejects
    deletes that would break references.
13. **Validation semantics:** The brief names cross-field rules but does not
    define numeric precision, a marks-total source, or exact week-boundary
    behavior. The precision choice is recorded in [ASSUMPTIONS.md](./ASSUMPTIONS.md).
14. **Admin audit detail:** The required filter fields are specified, but
    retention, redaction of personal data, and the precise shape of before
    and after diffs are not.
15. **Draft deletion:** The brief does not specify whether a faculty member
    may delete a draft. No scheme-delete endpoint is included in this contract.
