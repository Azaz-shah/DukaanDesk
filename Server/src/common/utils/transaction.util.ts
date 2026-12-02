import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Runs a serializable transaction and retries when PostgreSQL aborts it because
 * of a serialization conflict. Used where a count check must stay correct under
 * concurrent requests (plan limits, duplicate codes).
 */
export async function runSerializable<T>(
  client: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  attempts = 4,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await client.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const isSerializationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (!isSerializationConflict || attempt >= attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 25 * attempt));
    }
  }
}

/** Converts a Date to the ISO string used in responses. */
export function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}
