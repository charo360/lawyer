import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // Create system admin user (first user, no invitation needed)
  const hashedPassword = await bcrypt.hash('SecureAdmin123!', 12);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@judiciary.go.ke' },
    update: {},
    create: {
      email: 'admin@judiciary.go.ke',
      password: hashedPassword,
      firstName: 'System',
      lastName: 'Administrator',
      fullName: 'System Administrator',
      title: 'Mr.',
      role: 'ADMIN',
      status: 'ACTIVE',
      employeeId: 'ADMIN001',
      department: 'IT Administration',
      designation: 'System Administrator',
      twoFactorEnabled: true,
      preferences: {
        theme: 'light',
        language: 'en',
        dateFormat: 'DD/MM/YYYY',
        timezone: 'Africa/Nairobi',
      },
      notificationSettings: {
        email: true,
        sms: true,
        push: true,
        deadlineAlerts: true,
        hearingReminders: true,
      },
    },
  });

  console.log('✅ Created admin user:', adminUser.email);

  // Create sample judge users
  const judgePassword = await bcrypt.hash('Judge123!', 12);

  const judge1 = await prisma.user.upsert({
    where: { email: 'judge.kamau@judiciary.go.ke' },
    update: {},
    create: {
      email: 'judge.kamau@judiciary.go.ke',
      password: judgePassword,
      firstName: 'David',
      lastName: 'Kamau',
      fullName: 'Hon. Justice David Kamau',
      title: 'Hon. Justice',
      role: 'JUDGE',
      status: 'ACTIVE',
      employeeId: 'JDG001',
      department: 'High Court',
      designation: 'High Court Judge',
      invitedBy: adminUser.id,
      invitedAt: new Date(),
      invitationAcceptedAt: new Date(),
      preferences: {
        theme: 'light',
        language: 'en',
        dateFormat: 'DD/MM/YYYY',
        timezone: 'Africa/Nairobi',
      },
      notificationSettings: {
        email: true,
        sms: false,
        push: true,
        deadlineAlerts: true,
        hearingReminders: true,
      },
    },
  });

  const judge2 = await prisma.user.upsert({
    where: { email: 'judge.wanjiru@judiciary.go.ke' },
    update: {},
    create: {
      email: 'judge.wanjiru@judiciary.go.ke',
      password: judgePassword,
      firstName: 'Mary',
      lastName: 'Wanjiru',
      fullName: 'Hon. Justice Mary Wanjiru',
      title: 'Hon. Justice',
      role: 'JUDGE',
      status: 'ACTIVE',
      employeeId: 'JDG002',
      department: 'High Court',
      designation: 'High Court Judge',
      invitedBy: adminUser.id,
      invitedAt: new Date(),
      invitationAcceptedAt: new Date(),
      preferences: {
        theme: 'dark',
        language: 'en',
        dateFormat: 'DD/MM/YYYY',
        timezone: 'Africa/Nairobi',
      },
    },
  });

  console.log('✅ Created judge users');

  // Create sample registrar and clerk users
  const staffPassword = await bcrypt.hash('Staff123!', 12);

  const registrar = await prisma.user.upsert({
    where: { email: 'registrar@judiciary.go.ke' },
    update: {},
    create: {
      email: 'registrar@judiciary.go.ke',
      password: staffPassword,
      firstName: 'Peter',
      lastName: 'Mwangi',
      fullName: 'Peter Mwangi',
      title: 'Mr.',
      role: 'REGISTRAR',
      status: 'ACTIVE',
      employeeId: 'REG001',
      department: 'Registry',
      designation: 'Deputy Registrar',
      invitedBy: adminUser.id,
      invitedAt: new Date(),
      invitationAcceptedAt: new Date(),
    },
  });

  const clerk = await prisma.user.upsert({
    where: { email: 'clerk@judiciary.go.ke' },
    update: {},
    create: {
      email: 'clerk@judiciary.go.ke',
      password: staffPassword,
      firstName: 'Grace',
      lastName: 'Nyambura',
      fullName: 'Grace Nyambura',
      title: 'Ms.',
      role: 'CLERK',
      status: 'ACTIVE',
      employeeId: 'CLK001',
      department: 'Registry',
      designation: 'Court Clerk',
      invitedBy: registrar.id,
      invitedAt: new Date(),
      invitationAcceptedAt: new Date(),
    },
  });

  console.log('✅ Created staff users');
}

main()
  .catch((e) => {
    console.error('❌ Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
