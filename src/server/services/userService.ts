import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { sendWelcomeEmail } from './emailService.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const cleanName = (displayName || email.split('@')[0] || 'Household Member').trim();
    const [existing] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

    if (existing) {
      if (existing.email !== email && email) {
        const [updated] = await db
          .update(users)
          .set({ email, updatedAt: new Date() })
          .where(eq(users.id, existing.id))
          .returning();
        return updated;
      }
      return existing;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: cleanName,
      })
      .onConflictDoNothing({ target: users.uid })
      .returning();

    if (created) {
      if (created.email && created.email.includes('@')) {
        void sendWelcomeEmail(created.email, created.displayName).catch((err) => {
          console.error('Failed to send welcome email:', err instanceof Error ? err.message : err);
        });
      }
      return created;
    }

    // Concurrent first-time login inserted the row right before us
    const [raced] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (raced) {
      return raced;
    }
    throw new Error('Could not resolve newly created user record.');
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

