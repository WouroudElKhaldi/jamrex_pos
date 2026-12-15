import { Global, Injectable, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";

export type Tx = Prisma.TransactionClient;

/**
 * Two transactions met and PostgreSQL asks one of them to start again. Prisma reports it as P2034 from its own queries,
 * but as P2010 with PostgreSQL's code (40001 serialization, 40P01 deadlock) from a raw one, such as the receipt number.
 */
function isWriteConflict(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return err.code === "P2034" || (err.code === "P2010" && ["40001", "40P01"].includes(String(err.meta?.code)));
}

const MAX_ATTEMPTS = 10;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ log: ["warn", "error"] });
  }
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
  /**
   * Every write (and the audit row that describes it) runs in one serializable transaction, so
   * checks like "is this the last owner?" can't race. Serialization conflicts are retried.
   */
  async write<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.$transaction(fn, { isolationLevel: "Serializable", timeout: 15_000 });
      } catch (err) {
        if (!isWriteConflict(err) || attempt >= MAX_ATTEMPTS) throw err;
        // a short random wait, longer each time, so busy tills don't meet again on the next try
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * attempt));
      }
    }
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
