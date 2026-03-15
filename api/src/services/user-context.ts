import type { Prisma, PrismaClient } from "@prisma/client";

export const DEFAULT_USER_TIMEZONE = "America/New_York";

type UserReader =
  | Pick<PrismaClient, "user">
  | Pick<Prisma.TransactionClient, "user">;

export async function getUserTimezone(
  db: UserReader,
  userId: string,
  fallback: string = DEFAULT_USER_TIMEZONE
): Promise<string> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  return user?.timezone ?? fallback;
}
