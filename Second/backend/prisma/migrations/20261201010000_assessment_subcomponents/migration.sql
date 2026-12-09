CREATE TABLE `AssessmentSubcomponent` (
    `id` VARCHAR(191) NOT NULL,
    `assessmentComponentId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `marks` DOUBLE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `AssessmentSubcomponent_assessmentComponentId_idx`(`assessmentComponentId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `AssessmentSubcomponent_assessmentComponentId_fkey`
      FOREIGN KEY (`assessmentComponentId`) REFERENCES `AssessmentComponent`(`id`)
      ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
