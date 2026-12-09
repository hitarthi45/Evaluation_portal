# Phase 2 Extensibility Guide

Phase 1 establishes the foundational academic hierarchy, course outcomes, teaching scheme data engine, state machine, and approval lifecycle. Phase 2 features can plug directly into this schema without refactoring existing tables:

## 1. CO-PO Mapping & NAAC/NBA Attainment
In Phase 1, `CourseOutcome` defines granular outcomes (`CO1`, `CO2`...) per teaching scheme:
```prisma
// Phase 2 will add:
model ProgramOutcome {
  id          String   @id @default(uuid())
  programId   String
  code        String   // PO1, PO2... PO12, PSO1, PSO2
  description String
  program     Program  @relation(fields: [programId], references: [id])
}

model CoPoMapping {
  id          String         @id @default(uuid())
  coId        String
  poId        String
  correlation Int            // 1: Slight, 2: Moderate, 3: Substantial
  co          CourseOutcome  @relation(fields: [coId], references: [id])
  po          ProgramOutcome @relation(fields: [poId], references: [id])
}
```

## 2. Assessment Date Scheduling & Rubrics
In Phase 1, `AssessmentComponent` specifies planned evaluation components (Mid-Sem, Unit Tests, Practical) and marks:
```prisma
// Phase 2 will add:
model AssessmentSchedule {
  id                    String              @id @default(uuid())
  assessmentComponentId String
  examDate              DateTime
  startTime             String
  endTime               String
  venue                 String
  component             AssessmentComponent @relation(fields: [assessmentComponentId], references: [id])
}
```

## 3. Student Marks & Attainment Tracking
```prisma
// Phase 2 will add:
model StudentEvaluation {
  id                    String              @id @default(uuid())
  studentId             String
  assessmentComponentId String
  marksObtained         Float
  component             AssessmentComponent @relation(fields: [assessmentComponentId], references: [id])
}
```

None of the Phase 1 schema attributes, relations, or state machines need modification when Phase 2 tables are added.
