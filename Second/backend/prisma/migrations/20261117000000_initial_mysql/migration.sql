-- CreateTable
CREATE TABLE `AssessmentCourseOutcome` (
    `id` VARCHAR(191) NOT NULL,
    `assessmentId` VARCHAR(191) NOT NULL,
    `courseOutcomeId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `AssessmentCourseOutcome_assessmentId_courseOutcomeId_key`(`assessmentId`, `courseOutcomeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PracticalExperiment` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `experimentNumber` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `contactHours` DOUBLE NOT NULL,
    `orderIndex` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PracticalExperiment_teachingSchemeId_experimentNumber_key`(`teachingSchemeId`, `experimentNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExperimentCourseOutcome` (
    `id` VARCHAR(191) NOT NULL,
    `experimentId` VARCHAR(191) NOT NULL,
    `courseOutcomeId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `ExperimentCourseOutcome_experimentId_courseOutcomeId_key`(`experimentId`, `courseOutcomeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BloomDistribution` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `level` VARCHAR(191) NOT NULL,
    `percentage` INTEGER NOT NULL,

    UNIQUE INDEX `BloomDistribution_teachingSchemeId_level_key`(`teachingSchemeId`, `level`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LearningResource` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `resourceType` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `authors` VARCHAR(191) NULL,
    `publisher` VARCHAR(191) NULL,
    `url` VARCHAR(2048) NULL,
    `orderIndex` INTEGER NOT NULL DEFAULT 1,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProgramOutcome` (
    `id` VARCHAR(191) NOT NULL,
    `programId` VARCHAR(191) NOT NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `outcomeType` VARCHAR(191) NOT NULL DEFAULT 'PO',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ProgramOutcome_programId_academicYear_code_key`(`programId`, `academicYear`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SchemeCoPoMapping` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `courseOutcomeId` VARCHAR(191) NOT NULL,
    `programOutcomeId` VARCHAR(191) NOT NULL,
    `correlation` INTEGER NOT NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'FACULTY',

    UNIQUE INDEX `SchemeCoPoMapping_courseOutcomeId_programOutcomeId_key`(`courseOutcomeId`, `programOutcomeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AcademicDocument` (
    `id` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NOT NULL,
    `programId` VARCHAR(191) NULL,
    `courseId` VARCHAR(191) NULL,
    `semesterId` VARCHAR(191) NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `documentType` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `storageName` VARCHAR(191) NOT NULL,
    `mediaType` VARCHAR(191) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `uploadedById` VARCHAR(191) NOT NULL,
    `isPublished` BOOLEAN NOT NULL DEFAULT false,
    `publishedById` VARCHAR(191) NULL,
    `publishedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `AcademicDocument_storageName_key`(`storageName`),
    INDEX `AcademicDocument_departmentId_academicYear_documentType_idx`(`departmentId`, `academicYear`, `documentType`),
    INDEX `AcademicDocument_programId_academicYear_idx`(`programId`, `academicYear`),
    INDEX `AcademicDocument_courseId_academicYear_idx`(`courseId`, `academicYear`),
    INDEX `AcademicDocument_semesterId_academicYear_idx`(`semesterId`, `academicYear`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Department` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `hodId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Department_code_key`(`code`),
    UNIQUE INDEX `Department_hodId_key`(`hodId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Program` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `degreeLevel` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Program_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Semester` (
    `id` VARCHAR(191) NOT NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `semesterNumber` INTEGER NOT NULL,
    `term` VARCHAR(191) NOT NULL,
    `startDate` DATETIME(3) NULL,
    `endDate` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Semester_academicYear_semesterNumber_key`(`academicYear`, `semesterNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Course` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `departmentId` VARCHAR(191) NOT NULL,
    `programId` VARCHAR(191) NOT NULL,
    `semesterNumber` INTEGER NOT NULL,
    `courseType` VARCHAR(191) NOT NULL DEFAULT 'CORE',
    `lectureHours` DOUBLE NOT NULL DEFAULT 3,
    `tutorialHours` DOUBLE NOT NULL DEFAULT 0,
    `practicalHours` DOUBLE NOT NULL DEFAULT 0,
    `credits` DOUBLE NOT NULL DEFAULT 3,
    `totalTeachingHours` DOUBLE NOT NULL DEFAULT 45,
    `academicYear` VARCHAR(191) NOT NULL DEFAULT '2025-2026',
    `totalAssessmentMarks` DOUBLE NOT NULL DEFAULT 100,
    `weekCount` INTEGER NOT NULL DEFAULT 15,
    `prerequisites` TEXT NULL,
    `theoryContactHours` DOUBLE NOT NULL DEFAULT 0,
    `practicalContactHours` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Course_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CourseFacultyAssignment` (
    `id` VARCHAR(191) NOT NULL,
    `courseId` VARCHAR(191) NOT NULL,
    `facultyId` VARCHAR(191) NOT NULL,
    `semesterId` VARCHAR(191) NOT NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CourseFacultyAssignment_courseId_facultyId_semesterId_academ_key`(`courseId`, `facultyId`, `semesterId`, `academicYear`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StudentCourseEnrollment` (
    `id` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `courseId` VARCHAR(191) NOT NULL,
    `semesterId` VARCHAR(191) NOT NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StudentCourseEnrollment_courseId_semesterId_academicYear_idx`(`courseId`, `semesterId`, `academicYear`),
    UNIQUE INDEX `StudentCourseEnrollment_studentId_courseId_semesterId_academ_key`(`studentId`, `courseId`, `semesterId`, `academicYear`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TeachingScheme` (
    `id` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NULL,
    `courseId` VARCHAR(191) NOT NULL,
    `assignmentId` VARCHAR(191) NULL,
    `facultyId` VARCHAR(191) NOT NULL,
    `semesterId` VARCHAR(191) NOT NULL,
    `academicYear` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'DRAFT',
    `currentVersion` INTEGER NOT NULL DEFAULT 0,
    `lectureHours` DOUBLE NOT NULL,
    `tutorialHours` DOUBLE NOT NULL,
    `practicalHours` DOUBLE NOT NULL,
    `credits` DOUBLE NOT NULL,
    `totalPlannedHours` DOUBLE NOT NULL,
    `totalAssessmentMarks` DOUBLE NOT NULL DEFAULT 100,
    `courseObjective` TEXT NULL,
    `theoryContactHours` DOUBLE NOT NULL DEFAULT 0,
    `practicalContactHours` DOUBLE NOT NULL DEFAULT 0,
    `textbooks` VARCHAR(191) NOT NULL DEFAULT '[]',
    `referenceBooks` VARCHAR(191) NOT NULL DEFAULT '[]',
    `notesToHod` VARCHAR(191) NULL,
    `supportingFilePath` VARCHAR(191) NULL,
    `supportingFileName` VARCHAR(191) NULL,
    `approvedById` VARCHAR(191) NULL,
    `approvedAt` DATETIME(3) NULL,
    `approvalComments` VARCHAR(191) NULL,
    `isLocked` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    UNIQUE INDEX `TeachingScheme_documentId_key`(`documentId`),
    UNIQUE INDEX `TeachingScheme_assignmentId_key`(`assignmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CourseOutcome` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(191) NOT NULL,
    `description` VARCHAR(191) NOT NULL,
    `bloomLevel` VARCHAR(191) NULL,
    `orderIndex` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SchemeUnit` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `unitNumber` INTEGER NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `plannedStartWeek` INTEGER NOT NULL DEFAULT 1,
    `plannedEndWeek` INTEGER NOT NULL DEFAULT 2,
    `referenceMaterial` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UnitTopic` (
    `id` VARCHAR(191) NOT NULL,
    `unitId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `plannedHours` DOUBLE NOT NULL DEFAULT 1,
    `teachingMethod` VARCHAR(191) NOT NULL DEFAULT 'Chalk & Talk',
    `orderIndex` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TopicCourseOutcome` (
    `id` VARCHAR(191) NOT NULL,
    `topicId` VARCHAR(191) NOT NULL,
    `courseOutcomeId` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `TopicCourseOutcome_topicId_courseOutcomeId_key`(`topicId`, `courseOutcomeId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AssessmentComponent` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `componentType` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `maxMarks` DOUBLE NOT NULL,
    `coveredUnits` VARCHAR(191) NOT NULL DEFAULT '[]',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SchemeVersion` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `snapshotData` VARCHAR(191) NOT NULL,
    `submittedById` VARCHAR(191) NOT NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `hodComments` VARCHAR(191) NULL,
    `statusAtSnapshot` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `SchemeVersion_teachingSchemeId_versionNumber_key`(`teachingSchemeId`, `versionNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WorkflowComment` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NOT NULL,
    `authorRole` VARCHAR(191) NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `commentText` VARCHAR(191) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `recipientId` VARCHAR(191) NOT NULL,
    `senderId` VARCHAR(191) NULL,
    `title` VARCHAR(191) NOT NULL,
    `message` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `linkUrl` VARCHAR(191) NULL,
    `isRead` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `userRole` VARCHAR(191) NULL,
    `action` VARCHAR(191) NOT NULL,
    `entityType` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `details` VARCHAR(191) NULL,
    `ipAddress` VARCHAR(191) NULL,
    `userAgent` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Attachment` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `storageName` VARCHAR(191) NOT NULL,
    `mediaType` VARCHAR(191) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Attachment_teachingSchemeId_key`(`teachingSchemeId`),
    UNIQUE INDEX `Attachment_storageName_key`(`storageName`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TokenRevocation` (
    `id` VARCHAR(191) NOT NULL,
    `tokenId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `TokenRevocation_tokenId_key`(`tokenId`),
    INDEX `TokenRevocation_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AssessmentCourseOutcome` ADD CONSTRAINT `AssessmentCourseOutcome_assessmentId_fkey` FOREIGN KEY (`assessmentId`) REFERENCES `AssessmentComponent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AssessmentCourseOutcome` ADD CONSTRAINT `AssessmentCourseOutcome_courseOutcomeId_fkey` FOREIGN KEY (`courseOutcomeId`) REFERENCES `CourseOutcome`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PracticalExperiment` ADD CONSTRAINT `PracticalExperiment_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExperimentCourseOutcome` ADD CONSTRAINT `ExperimentCourseOutcome_experimentId_fkey` FOREIGN KEY (`experimentId`) REFERENCES `PracticalExperiment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExperimentCourseOutcome` ADD CONSTRAINT `ExperimentCourseOutcome_courseOutcomeId_fkey` FOREIGN KEY (`courseOutcomeId`) REFERENCES `CourseOutcome`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BloomDistribution` ADD CONSTRAINT `BloomDistribution_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LearningResource` ADD CONSTRAINT `LearningResource_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProgramOutcome` ADD CONSTRAINT `ProgramOutcome_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `Program`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeCoPoMapping` ADD CONSTRAINT `SchemeCoPoMapping_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeCoPoMapping` ADD CONSTRAINT `SchemeCoPoMapping_courseOutcomeId_fkey` FOREIGN KEY (`courseOutcomeId`) REFERENCES `CourseOutcome`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeCoPoMapping` ADD CONSTRAINT `SchemeCoPoMapping_programOutcomeId_fkey` FOREIGN KEY (`programOutcomeId`) REFERENCES `ProgramOutcome`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `Program`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_semesterId_fkey` FOREIGN KEY (`semesterId`) REFERENCES `Semester`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AcademicDocument` ADD CONSTRAINT `AcademicDocument_publishedById_fkey` FOREIGN KEY (`publishedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Department` ADD CONSTRAINT `Department_hodId_fkey` FOREIGN KEY (`hodId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Program` ADD CONSTRAINT `Program_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Course` ADD CONSTRAINT `Course_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Course` ADD CONSTRAINT `Course_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `Program`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CourseFacultyAssignment` ADD CONSTRAINT `CourseFacultyAssignment_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CourseFacultyAssignment` ADD CONSTRAINT `CourseFacultyAssignment_facultyId_fkey` FOREIGN KEY (`facultyId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CourseFacultyAssignment` ADD CONSTRAINT `CourseFacultyAssignment_semesterId_fkey` FOREIGN KEY (`semesterId`) REFERENCES `Semester`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentCourseEnrollment` ADD CONSTRAINT `StudentCourseEnrollment_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentCourseEnrollment` ADD CONSTRAINT `StudentCourseEnrollment_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StudentCourseEnrollment` ADD CONSTRAINT `StudentCourseEnrollment_semesterId_fkey` FOREIGN KEY (`semesterId`) REFERENCES `Semester`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeachingScheme` ADD CONSTRAINT `TeachingScheme_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `Course`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeachingScheme` ADD CONSTRAINT `TeachingScheme_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `CourseFacultyAssignment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeachingScheme` ADD CONSTRAINT `TeachingScheme_facultyId_fkey` FOREIGN KEY (`facultyId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeachingScheme` ADD CONSTRAINT `TeachingScheme_semesterId_fkey` FOREIGN KEY (`semesterId`) REFERENCES `Semester`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TeachingScheme` ADD CONSTRAINT `TeachingScheme_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CourseOutcome` ADD CONSTRAINT `CourseOutcome_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeUnit` ADD CONSTRAINT `SchemeUnit_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UnitTopic` ADD CONSTRAINT `UnitTopic_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `SchemeUnit`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TopicCourseOutcome` ADD CONSTRAINT `TopicCourseOutcome_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `UnitTopic`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TopicCourseOutcome` ADD CONSTRAINT `TopicCourseOutcome_courseOutcomeId_fkey` FOREIGN KEY (`courseOutcomeId`) REFERENCES `CourseOutcome`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AssessmentComponent` ADD CONSTRAINT `AssessmentComponent_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeVersion` ADD CONSTRAINT `SchemeVersion_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SchemeVersion` ADD CONSTRAINT `SchemeVersion_submittedById_fkey` FOREIGN KEY (`submittedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkflowComment` ADD CONSTRAINT `WorkflowComment_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `WorkflowComment` ADD CONSTRAINT `WorkflowComment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_recipientId_fkey` FOREIGN KEY (`recipientId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attachment` ADD CONSTRAINT `Attachment_teachingSchemeId_fkey` FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TokenRevocation` ADD CONSTRAINT `TokenRevocation_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
