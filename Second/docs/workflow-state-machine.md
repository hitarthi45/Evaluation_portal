# Workflow State Machine Specification

## Allowed States
1. `DRAFT`: Initial state when created by Faculty. Editable only by its owner.
2. `SUBMITTED`: Faculty has submitted the scheme. Locked for Faculty editing and awaiting an explicit HOD review action. The first immutable version snapshot is captured.
3. `UNDER_REVIEW`: Set only when an authorized HOD explicitly starts review. Opening or reading the scheme does not change its status.
4. `RETURNED_FOR_CORRECTION`: HOD has returned the scheme with a non-empty comment. Unlocks editing for its Faculty owner.
5. `APPROVED`: HOD has approved the scheme. Scheme is locked server-side; an official PDF can be downloaded.

## State Transition Diagram
```mermaid
stateDiagram-v2
    [*] --> DRAFT : Faculty creates scheme
    DRAFT --> SUBMITTED : Faculty submits (creates version snapshot v1)
    SUBMITTED --> UNDER_REVIEW : HOD explicitly starts review
    
    UNDER_REVIEW --> RETURNED_FOR_CORRECTION : HOD returns (non-whitespace comment required)
    UNDER_REVIEW --> APPROVED : HOD approves (locks scheme, generates PDF)
    
    RETURNED_FOR_CORRECTION --> SUBMITTED : Faculty edits and resubmits (creates version snapshot v2+)
    
    APPROVED --> [*] : Locked, read-only
```

## Transition Matrix & Validation Rules

| Source State | Target State | Authorized Role | Pre-conditions | Post-actions |
|---|---|---|---|---|
| `*` | `DRAFT` | `FACULTY` | Valid course assignment owned by faculty | Creates editable draft |
| `DRAFT` | `SUBMITTED` | `FACULTY` (Owner) | Server validation passes | Creates immutable v1 snapshot, notifies HOD |
| `SUBMITTED` | `UNDER_REVIEW` | `HOD` (Matching dept) | Explicit Start review action | Status updated, audit log entry created |
| `UNDER_REVIEW` | `RETURNED_FOR_CORRECTION` | `HOD` (Matching dept) | Comment contains at least one non-whitespace character | Saves comment, unlocks scheme for owner, notifies Faculty |
| `UNDER_REVIEW` | `APPROVED` | `HOD` (Matching dept) | None | Stamps approver and approval time, locks scheme, notifies Faculty |
| `RETURNED_FOR_CORRECTION` | `SUBMITTED` | `FACULTY` (Owner) | Validation checks pass | Increments version number, creates a new immutable snapshot, notifies HOD |

`APPROVED` schemes are immutable. Edit attempts and illegal state transitions
are rejected by the server with `409 Conflict`. Faculty may edit only their
own schemes, and HODs may review or act only on schemes in their department.
