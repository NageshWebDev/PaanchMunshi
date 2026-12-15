import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { devCredentialsMatch, isDevLoginEnabled } from "@/lib/dev-login";

const GMAIL_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
].join(" ");

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  pages: { signIn: "/signin" },
  session: { strategy: "jwt" },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: {
        params: {
          prompt: "consent",
          access_type: "offline",
          response_type: "code",
          scope: GMAIL_SCOPES,
        },
      },
    }),
    ...(isDevLoginEnabled()
      ? [
          Credentials({
            credentials: {
              email: { label: "Email", type: "email" },
              password: { label: "Password", type: "password" },
            },
            authorize: async (credentials) => {
              if (!devCredentialsMatch(credentials?.email, credentials?.password)) return null;
              const { syncDevUser } = await import("@/lib/users");
              const email = String(credentials?.email ?? "");
              const userId = await syncDevUser(email);
              if (!userId) return null;
              return { id: userId, email: email.trim().toLowerCase(), name: "Dev" };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    async jwt({ token, account, profile, user }) {
      if (account?.provider === "google") {
        const { syncGoogleUser } = await import("@/lib/users");
        token.userId = await syncGoogleUser({
          email: token.email,
          name: token.name,
          image: typeof token.picture === "string" ? token.picture : undefined,
          googleSub: profile?.sub ?? token.sub,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at,
          scope: account.scope,
        });
      } else if (account?.provider === "credentials" && isDevLoginEnabled() && user?.id) {
        token.userId = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId ?? "";
      }
      return session;
    },
  },
});
