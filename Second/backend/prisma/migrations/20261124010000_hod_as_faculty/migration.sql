UPDATE `User`
SET `role` = 'FACULTY'
WHERE `role` = 'HOD';

UPDATE `WorkflowComment`
SET `authorRole` = 'FACULTY'
WHERE `authorRole` = 'HOD';
