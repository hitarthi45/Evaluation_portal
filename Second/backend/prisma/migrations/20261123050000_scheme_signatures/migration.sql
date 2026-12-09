CREATE TABLE `SchemeSignature` (
    `id` VARCHAR(191) NOT NULL,
    `teachingSchemeId` VARCHAR(191) NOT NULL,
    `signerId` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `storageName` VARCHAR(191) NOT NULL,
    `mediaType` VARCHAR(191) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `signedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE UNIQUE INDEX `SchemeSignature_teachingSchemeId_role_key`
ON `SchemeSignature`(`teachingSchemeId`, `role`);

CREATE UNIQUE INDEX `SchemeSignature_storageName_key`
ON `SchemeSignature`(`storageName`);

CREATE INDEX `SchemeSignature_signerId_idx`
ON `SchemeSignature`(`signerId`);

ALTER TABLE `SchemeSignature`
ADD CONSTRAINT `SchemeSignature_teachingSchemeId_fkey`
FOREIGN KEY (`teachingSchemeId`) REFERENCES `TeachingScheme`(`id`)
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `SchemeSignature`
ADD CONSTRAINT `SchemeSignature_signerId_fkey`
FOREIGN KEY (`signerId`) REFERENCES `User`(`id`)
ON DELETE RESTRICT ON UPDATE CASCADE;
