# Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    User ||--o{ Department : "manages as HOD"
    Department ||--o{ User : "belongs to"
    Department ||--o{ Program : "offers"
    Program ||--o{ Course : "contains"
    Department ||--o{ Course : "administers"
    Semester ||--o{ CourseFacultyAssignment : "schedules"
    Course ||--o{ CourseFacultyAssignment : "assigned in"
    User ||--o{ CourseFacultyAssignment : "taught by"
    User ||--o{ StudentCourseEnrollment : "enrolled as"
    Course ||--o{ StudentCourseEnrollment : "enrollment"
    Semester ||--o{ StudentCourseEnrollment : "enrollment period"
    Program ||--o{ ProgramOutcome : "defines"
    TeachingScheme ||--o{ SchemeCoPoMapping : "maps outcomes"
    CourseOutcome ||--o{ SchemeCoPoMapping : "mapped from"
    ProgramOutcome ||--o{ SchemeCoPoMapping : "mapped to"
    TeachingScheme ||--o{ PracticalExperiment : "contains"
    TeachingScheme ||--o{ TeachingMethodology : "defines"
    PracticalExperiment ||--o{ ExperimentCourseOutcome : "maps to"
    CourseOutcome ||--o{ ExperimentCourseOutcome : "linked outcome"
    AssessmentComponent ||--o{ AssessmentCourseOutcome : "maps to"
    CourseOutcome ||--o{ AssessmentCourseOutcome : "linked outcome"
    AssessmentComponent ||--o{ AssessmentSubcomponent : "contains"
    TeachingScheme ||--o{ BloomDistribution : "distributes"
    TeachingScheme ||--o{ LearningResource : "references"
    Department ||--o{ AcademicDocument : "stores"
    Program ||--o{ AcademicDocument : "stores"
    Course ||--o{ AcademicDocument : "stores"
    Semester ||--o{ AcademicDocument : "stores"
    
    Course ||--o{ TeachingScheme : "has"
    User ||--o{ TeachingScheme : "authored by (Faculty)"
    User ||--o{ TeachingScheme : "approved by (HOD)"
    TeachingScheme ||--o{ SchemeSignature : "has signatures"
    User ||--o{ SchemeSignature : "signs"
    Semester ||--o{ TeachingScheme : "applies to"

    TeachingScheme ||--o{ CourseOutcome : "defines"
    TeachingScheme ||--o{ SchemeUnit : "contains"
    SchemeUnit ||--o{ UnitTopic : "subdivides into"
    TeachingScheme ||--o{ AssessmentComponent : "evaluates with"
    TeachingScheme ||--o{ SchemeVersion : "snapshots"
    TeachingScheme ||--o{ WorkflowComment : "receives"
    
    User ||--o{ Notification : "receives"
    User ||--o{ AuditLog : "triggers"

    User {
        string id PK
        string email UK
        string passwordHash
        string fullName
        string role "ADMIN | FACULTY | STUDENT"
        string departmentId FK
        datetime createdAt
        datetime updatedAt
    }

    Department {
        string id PK
        string name
        string code UK
        string hodId FK
    }

    Program {
        string id PK
        string name
        string code UK
        string degreeLevel "UG | PG | DIPLOMA"
        string departmentId FK
    }

    Semester {
        string id PK
        string academicYear
        int semesterNumber
        string term "ODD | EVEN"
        boolean isActive
    }

    Course {
        string id PK
        string code UK
        string title
        string departmentId FK
        string programId FK
        int semesterNumber
        string courseType "CORE | ELECTIVE | LAB"
        int lectureHours
        int tutorialHours
        int practicalHours
        int credits
        int totalTeachingHours
    }

    CourseFacultyAssignment {
        string id PK
        string courseId FK
        string facultyId FK
        string semesterId FK
        string academicYear
    }

    TeachingScheme {
        string id PK
        string documentId UK
        string courseId FK
        string facultyId FK
        string semesterId FK
        string academicYear
        string status
        int currentVersion
        int lectureHours
        int tutorialHours
        int practicalHours
        int credits
        int totalPlannedHours
        int totalAssessmentMarks
        string textbooks
        string referenceBooks
        string notesToHod
        string supportingFilePath
        string supportingFileName
        string approvedById FK
        datetime approvedAt
        string approvalComments
        boolean isLocked
    }

    SchemeSignature {
        string id PK
        string teachingSchemeId FK
        string signerId FK
        string role "FACULTY | HOD"
        string storageName UK
        string mediaType
        int sizeBytes
        datetime signedAt
    }

    CourseOutcome {
        string id PK
        string teachingSchemeId FK
        string code
        string description
        string bloomLevel
        int orderIndex
    }

    SchemeUnit {
        string id PK
        string teachingSchemeId FK
        int unitNumber
        string title
        int plannedStartWeek
        int plannedEndWeek
        string referenceMaterial
    }

    TeachingMethodology {
        string id PK
        string teachingSchemeId FK
        string methodology
        string description
        int orderIndex
    }

    UnitTopic {
        string id PK
        string unitId FK
        string title
        int plannedHours
        string teachingMethod
        string linkedCOs
        int orderIndex
    }

    AssessmentComponent {
        string id PK
        string teachingSchemeId FK
        string componentType
        string title
        float maxMarks "original component marks"
        float normalizedMarks "proportional share of 100"
        string classification "optional E/I/P"
        string coveredUnits
    }

    AssessmentSubcomponent {
        string id PK
        string assessmentComponentId FK
        string title
        string description
        float marks
    }

    SchemeVersion {
        string id PK
        string teachingSchemeId FK
        int versionNumber
        string snapshotData
        string submittedById FK
        datetime submittedAt
        string hodComments
        string statusAtSnapshot
    }

    WorkflowComment {
        string id PK
        string teachingSchemeId FK
        string authorId FK
        string authorRole
        string action
        string commentText
        int versionNumber
    }

    Notification {
        string id PK
        string recipientId FK
        string senderId FK
        string title
        string message
        string type
        string linkUrl
        boolean isRead
    }

    AuditLog {
        string id PK
        string userId FK
        string userRole
        string action
        string entityType
        string entityId
        string details
        string ipAddress
        string userAgent
    }

    StudentCourseEnrollment {
        string id PK
        string studentId FK
        string courseId FK
        string semesterId FK
        string academicYear
    }

    ProgramOutcome {
        string id PK
        string programId FK
        string academicYear
        string code
        string description
        string outcomeType "PO | PSO"
    }

    SchemeCoPoMapping {
        string id PK
        string teachingSchemeId FK
        string courseOutcomeId FK
        string programOutcomeId FK
        int correlation "0-3"
        string source
    }

    PracticalExperiment {
        string id PK
        string teachingSchemeId FK
        int experimentNumber
        string title
        float contactHours
    }

    BloomDistribution {
        string id PK
        string teachingSchemeId FK
        string level
        int percentage
    }

    LearningResource {
        string id PK
        string teachingSchemeId FK
        string resourceType
        string title
        string authors
        string publisher
        string url
    }

    AcademicDocument {
        string id PK
        string departmentId FK
        string programId FK
        string courseId FK
        string semesterId FK
        string academicYear
        string documentType
        string storageName UK
        string extractedSyllabus "cached JSON from uploaded syllabus"
        boolean isPublished
    }
```
