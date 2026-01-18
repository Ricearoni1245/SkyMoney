import { PrismaClient } from "@prisma/client";

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed: Record<string, string | boolean> = {};
  for (const arg of args) {
    if (arg.startsWith("--")) {
      const [key, value] = arg.slice(2).split("=");
      parsed[key] = value === undefined ? true : value;
    }
  }
  return parsed;
}

const prisma = new PrismaClient();

async function main() {
  const args = parseArgs();
  const planId = args["planId"] as string | undefined;

  if (!planId) {
    const plans = await prisma.fixedPlan.findMany({
      orderBy: { dueOn: "asc" },
      take: 10,
      select: {
        id: true,
        userId: true,
        name: true,
        dueOn: true,
        cycleStart: true,
        periodDays: true,
        totalCents: true,
        fundedCents: true,
      },
    });
    console.log(
      JSON.stringify(
        plans,
        (_k, v) => (typeof v === "bigint" ? v.toString() : v),
        2
      )
    );
    return;
  }

  const data: any = {};
  if (args["dueOn"]) data.dueOn = new Date(String(args["dueOn"]));
  if (args["cycleStart"]) data.cycleStart = new Date(String(args["cycleStart"]));
  if (args["periodDays"]) data.periodDays = Number(args["periodDays"]);
  if (args["fundedCents"]) data.fundedCents = BigInt(args["fundedCents"]);
  if (args["totalCents"]) data.totalCents = BigInt(args["totalCents"]);

  if (Object.keys(data).length === 0) {
    console.log("No fields provided to update.");
    return;
  }

  const updated = await prisma.fixedPlan.update({
    where: { id: planId },
    data,
    select: { id: true, name: true, dueOn: true, cycleStart: true, fundedCents: true },
  });
  console.log("Updated plan:", updated);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
