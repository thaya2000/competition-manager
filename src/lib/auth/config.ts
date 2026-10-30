import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Role } from "./permissions";

/** How long a signed-in session may go without re-reading the user row. */
const ACTIVE_RECHECK_MS = 60_000;

const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  pages: { signIn: "/login" },
  trustHost: true,
  providers: [
    Credentials({
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const user = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
        if (!user || !user.active) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        return { id: user.id, name: user.name, email: user.email, role: user.role, locale: user.locale } as never;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      const now = Date.now();
      if (user) {
        token.uid = user.id;
        token.role = (user as { role: Role }).role;
        token.locale = (user as { locale: string }).locale;
        token.checkedAt = now;
        return token;
      }
      // Re-check the account at most once a minute: deactivation and role changes take effect without a re-login.
      if (now - ((token.checkedAt as number | undefined) ?? 0) > ACTIVE_RECHECK_MS) {
        const row = await db.user.findUnique({ where: { id: token.uid as string }, select: { active: true, role: true } });
        if (!row || !row.active) return null;
        token.role = row.role;
        token.checkedAt = now;
      }
      return token;
    },
    session({ session, token }) {
      Object.assign(session.user, { id: token.uid, role: token.role, locale: token.locale });
      return session;
    },
  },
});
