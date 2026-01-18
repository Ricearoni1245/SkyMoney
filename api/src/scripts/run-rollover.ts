import { PrismaClient } from "@prisma/client";
import { rolloverFixedPlans } from "../jobs/rollover.js";

const prisma = new PrismaClient();

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed: Record<string, string | boolean> = {};
  for (const arg of args) {
    if (arg.startsWith("--")) {
      const [key, value] = arg.slice(2).split("=");
      if (value === undefined) {
        parsed[key] = true;
      } else {
        parsed[key] = value;
      }
    }
  }
  return parsed;
}

async function main() {
  const args = parseArgs();
  const asOfRaw = (args["asOf"] as string | undefined) ?? undefined;
  const asOf = asOfRaw ? new Date(asOfRaw) : new Date();
  const dryRun = Boolean(args["dry-run"] ?? args["dryRun"]);

  const results = await rolloverFixedPlans(prisma, asOf, { dryRun });
  console.log(
    JSON.stringify(
      {
        asOf: asOf.toISOString(),
        dryRun,
        processed: results.length,
        results,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
