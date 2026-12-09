import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { getServerSession } from "next-auth";
import { connectDB } from "./db";
import { UserModel, type UserRole } from "@/models/User";
import { verifyPassword } from "./passwords";
import { logger } from "./logger";
import { unauthorized, forbidden } from "./errors";

/**
 * Credentials-based auth (NextAuth v4, JWT sessions — no DB session store).
 * - Passwords are bcrypt hashes; plaintext is never stored or logged.
 * - The session payload carries the role so RBAC checks are server-side
 *   everywhere.
 * - NEXTAUTH_SECRET is required in production; NextAuth refuses to start
 *   without it.
 */

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 }, // 8h sessions
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        try {
          await connectDB();
          const user = await UserModel.findOne({ email: credentials.email.toLowerCase() }).select(
            "+passwordHash",
          );
          if (!user || !user.isActive) {
            logger.warn("login failed: unknown or inactive user", { email: credentials.email });
            return null;
          }
          const valid = await verifyPassword(credentials.password, user.passwordHash);
          if (!valid) {
            logger.warn("login failed: wrong password", { userId: String(user._id) });
            return null;
          }
          return {
            id: String(user._id),
            email: user.email,
            name: user.name,
            role: user.role,
          } as unknown as { id: string; email: string; name: string };
        } catch (err) {
          logger.error("login error", { error: err instanceof Error ? err.message : String(err) });
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.email = user.email;
        token.name = user.name;
        token.role = (user as unknown as { role?: UserRole }).role ?? "editor";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as unknown as SessionUser).id = token.sub ?? "";
        (session.user as unknown as SessionUser).role = (token.role as UserRole) ?? "editor";
        session.user.email = token.email ?? "";
        session.user.name = token.name ?? "";
      }
      return session;
    },
  },
};

/** Returns the signed-in user, or throws 401. Use in every protected route/page. */
export async function requireSession(): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as SessionUser | undefined;
  if (!user?.id) throw unauthorized();
  return user;
}

/** Same as requireSession, plus a role check. Throws 403 when the role is insufficient. */
export async function requireRole(...roles: UserRole[]): Promise<SessionUser> {
  const user = await requireSession();
  if (!roles.includes(user.role)) {
    throw forbidden(`This action requires one of these roles: ${roles.join(", ")}.`);
  }
  return user;
}
