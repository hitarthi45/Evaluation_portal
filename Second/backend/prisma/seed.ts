import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('--- Starting Seed Script ---');

  const seededAdmin = await prisma.user.findUnique({ where: { email: 'admin@evalportal.edu' } });
  if (seededAdmin) {
    console.log('Demo seed account already exists; leaving the database unchanged.');
    return;
  }

  const existingDataCounts = await Promise.all([
    prisma.user.count(),
    prisma.department.count(),
    prisma.program.count(),
    prisma.semester.count(),
    prisma.course.count(),
    prisma.courseFacultyAssignment.count(),
    prisma.teachingScheme.count(),
    prisma.academicDocument.count(),
  ]);
  if (existingDataCounts.some((count) => count > 0)) {
    throw new Error('Refusing to seed a non-empty database. Use an empty development database.');
  }

  // 1. Create Department
  const cseDept = await prisma.department.create({
    data: {
      name: 'Computer Science & Engineering',
      code: 'CSE',
    },
  });

  // 2. Passwords
  const adminPass = await bcrypt.hash('Admin@123', 10);
  const hodPass = await bcrypt.hash('Hod@123', 10);
  const facultyPass = await bcrypt.hash('Faculty@123', 10);
  const studentPass = await bcrypt.hash('Student@123', 10);

  // 3. Create Admin
  const admin = await prisma.user.create({
    data: {
      email: 'admin@evalportal.edu',
      passwordHash: adminPass,
      fullName: 'System Administrator',
      role: 'ADMIN',
    },
  });

  // 4. Create HOD
  const hod = await prisma.user.create({
    data: {
      email: 'hod.cs@evalportal.edu',
      passwordHash: hodPass,
      fullName: 'Dr. Katherine Johnson (HOD)',
      role: 'FACULTY',
      departmentId: cseDept.id,
    },
  });

  // Link HOD to Department
  await prisma.department.update({
    where: { id: cseDept.id },
    data: { hodId: hod.id },
  });

  // 5. Create 3 Faculty Members
  const faculty1 = await prisma.user.create({
    data: {
      email: 'faculty1.cs@evalportal.edu',
      passwordHash: facultyPass,
      fullName: 'Prof. Alan Turing',
      role: 'FACULTY',
      departmentId: cseDept.id,
    },
  });

  const faculty2 = await prisma.user.create({
    data: {
      email: 'faculty2.cs@evalportal.edu',
      passwordHash: facultyPass,
      fullName: 'Prof. Ada Lovelace',
      role: 'FACULTY',
      departmentId: cseDept.id,
    },
  });

  const faculty3 = await prisma.user.create({
    data: {
      email: 'faculty3.cs@evalportal.edu',
      passwordHash: facultyPass,
      fullName: 'Prof. Claude Shannon',
      role: 'FACULTY',
      departmentId: cseDept.id,
    },
  });

  const student = await prisma.user.create({
    data: {
      email: 'student1.cs@evalportal.edu',
      passwordHash: studentPass,
      fullName: 'Alex Morgan',
      role: 'STUDENT',
      departmentId: cseDept.id,
    },
  });

  // 6. Create Program
  const program = await prisma.program.create({
    data: {
      name: 'B.Tech in Computer Science & Engineering',
      code: 'BTECH-CSE',
      degreeLevel: 'UG',
      departmentId: cseDept.id,
    },
  });

  // 7. Create Semesters
  const sem5 = await prisma.semester.create({
    data: {
      academicYear: '2025-2026',
      semesterNumber: 5,
      term: 'ODD',
      isActive: true,
    },
  });

  const sem6 = await prisma.semester.create({
    data: {
      academicYear: '2025-2026',
      semesterNumber: 6,
      term: 'EVEN',
      isActive: false,
    },
  });

  await prisma.programOutcome.createMany({
    data: [
      { programId: program.id, academicYear: '2025-2026', code: 'PO1', description: 'Apply computing and mathematical foundations to solve engineering problems.' },
      { programId: program.id, academicYear: '2025-2026', code: 'PO2', description: 'Analyze complex computing problems and evaluate evidence-based solutions.' },
      { programId: program.id, academicYear: '2025-2026', code: 'PSO1', outcomeType: 'PSO', description: 'Design and develop software systems using current computing technologies.' },
    ],
  });

  // 8. Create 5 Courses
  const course1 = await prisma.course.create({
    data: {
      code: 'CS301',
      title: 'Data Structures & Algorithms',
      departmentId: cseDept.id,
      programId: program.id,
      semesterNumber: 5,
      courseType: 'CORE',
      lectureHours: 3,
      tutorialHours: 1,
      practicalHours: 0,
      credits: 4,
      totalTeachingHours: 45,
    },
  });

  const course2 = await prisma.course.create({
    data: {
      code: 'CS302',
      title: 'Database Management Systems',
      departmentId: cseDept.id,
      programId: program.id,
      semesterNumber: 5,
      courseType: 'CORE',
      lectureHours: 3,
      tutorialHours: 0,
      practicalHours: 2,
      credits: 4,
      totalTeachingHours: 45,
    },
  });

  const course3 = await prisma.course.create({
    data: {
      code: 'CS303',
      title: 'Operating Systems',
      departmentId: cseDept.id,
      programId: program.id,
      semesterNumber: 5,
      courseType: 'CORE',
      lectureHours: 3,
      tutorialHours: 0,
      practicalHours: 0,
      credits: 3,
      totalTeachingHours: 40,
    },
  });

  const course4 = await prisma.course.create({
    data: {
      code: 'CS304',
      title: 'Computer Networks',
      departmentId: cseDept.id,
      programId: program.id,
      semesterNumber: 5,
      courseType: 'CORE',
      lectureHours: 3,
      tutorialHours: 0,
      practicalHours: 0,
      credits: 3,
      totalTeachingHours: 40,
    },
  });

  const course5 = await prisma.course.create({
    data: {
      code: 'CS305',
      title: 'Artificial Intelligence',
      departmentId: cseDept.id,
      programId: program.id,
      semesterNumber: 5,
      courseType: 'ELECTIVE',
      lectureHours: 3,
      tutorialHours: 0,
      practicalHours: 0,
      credits: 3,
      totalTeachingHours: 40,
    },
  });

  // 9. Assign Faculty to Courses
  await prisma.courseFacultyAssignment.createMany({
    data: [
      {
        courseId: course1.id,
        facultyId: faculty1.id,
        semesterId: sem5.id,
        academicYear: '2025-2026',
      },
      {
        courseId: course2.id,
        facultyId: faculty1.id,
        semesterId: sem5.id,
        academicYear: '2025-2026',
      },
      {
        courseId: course3.id,
        facultyId: faculty2.id,
        semesterId: sem5.id,
        academicYear: '2025-2026',
      },
      {
        courseId: course4.id,
        facultyId: faculty3.id,
        semesterId: sem5.id,
        academicYear: '2025-2026',
      },
    ],
  });

  await prisma.studentCourseEnrollment.create({
    data: {
      studentId: student.id,
      courseId: course1.id,
      semesterId: sem5.id,
      academicYear: '2025-2026',
    },
  });

  console.log('--- Seed Completed Successfully ---');
}

main()
  .catch((e) => {
    console.error('Seed Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
