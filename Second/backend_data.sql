CREATE DATABASE IF NOT EXISTS evaluation_portal;
CREATE DATABASE IF NOT EXISTS evaluation_portal_shadow;

CREATE USER IF NOT EXISTS 'evaluser'@'%' IDENTIFIED BY 'change-me';

GRANT ALL PRIVILEGES ON evaluation_portal.* TO 'evaluser'@'%';
GRANT ALL PRIVILEGES ON evaluation_portal_shadow.* TO 'evaluser'@'%';

ALTER USER 'evaluser'@'%' IDENTIFIED BY 'change-me';
GRANT ALL PRIVILEGES ON evaluation_portal.* TO 'evaluser'@'%';
GRANT ALL PRIVILEGES ON evaluation_portal_shadow.* TO 'evaluser'@'%';