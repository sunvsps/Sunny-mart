import type { Db, Prisma } from '../db.js';

type Tx = Pick<Db, 'notification'> | Prisma.TransactionClient;

export async function notify(tx: Tx, input: { userId: string; kind: string; title: string; body: string; href?: string | null }) {
  return tx.notification.create({ data: input });
}
