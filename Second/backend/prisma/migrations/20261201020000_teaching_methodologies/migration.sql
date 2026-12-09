CREATE TABLE `TeachingMethodology` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `methodology` VARCHAR(300) NOT NULL,
    `description` TEXT NOT NULL,
    `orderIndex` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TeachingMethodology_teachingSchemeId_orderIndex_idx`(`teachingSchemeId`, `orderIndex`),
    PRIMARY KEY (`id`),
    CONSTRAINT `TeachingMethodology_teachingSchemeId_fkey`
      FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`)
      ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
