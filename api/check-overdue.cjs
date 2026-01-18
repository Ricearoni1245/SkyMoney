// Script to check overdue status of test user
const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  
  try {
    const user = await prisma.user.findUnique({
      where: { email: 'test@skymoney.com' }
    });
    
    if (!user) {
      console.log('❌ Test user not found. Run create-test-user.cjs first.');
      return;
    }
    
    console.log('✅ Found test user:', user.email);
    
    const plans = await prisma.fixedPlan.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        name: true,
        totalCents: true,
        fundedCents: true,
        isOverdue: true,
        overdueAmount: true,
        overdueSince: true,
      },
    });
    
    console.log('\n📋 Fixed Plans:');
    for (const plan of plans) {
      console.log(`\n  ${plan.name}:`);
      console.log(`    Total: $${Number(plan.totalCents) / 100}`);
      console.log(`    Funded: $${Number(plan.fundedCents) / 100}`);
      console.log(`    Overdue: ${plan.isOverdue ? 'YES' : 'NO'}`);
      if (plan.isOverdue) {
        console.log(`    Overdue Amount: $${plan.overdueAmount / 100}`);
        console.log(`    Overdue Since: ${plan.overdueSince}`);
      }
    }
    
  } finally {
    await prisma.$disconnect();
  }
}

main();
