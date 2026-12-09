import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { magicLink } from "better-auth/plugins";
import { linkEmail, sendInBackground } from "./email.js";

// BETTER_AUTH_SECRET and BETTER_AUTH_URL are read from the environment.
export const auth = betterAuth({
  // In-memory storage keeps the example self-contained: users are gone on restart.
  // Use your real database adapter (Postgres, MySQL, SQLite, Prisma, Drizzle, ...) in an app.
  database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),

  emailAndPassword: {
    enabled: true,
    // No session until the address is verified.
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url, token }) => {
      void sendInBackground(
        "reset-password",
        linkEmail(
          user.email,
          "Reset your password",
          "Someone asked to reset the password for your account. If it was you, choose a new password:",
          "Reset password",
          url,
          "The link expires in 1 hour. If you didn't ask for this, ignore this email; your password stays the same.",
        ),
        token,
      );
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token }) => {
      void sendInBackground(
        "verify-email",
        linkEmail(
          user.email,
          "Verify your email address",
          "Thanks for signing up. Confirm this is your email address:",
          "Verify email",
          url,
          "If you didn't create an account, ignore this email.",
        ),
        token,
      );
    },
  },

  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url, token }) => {
        void sendInBackground(
          "magic-link",
          linkEmail(
            email,
            "Your sign-in link",
            "Use this link to sign in. It works once and expires in 5 minutes:",
            "Sign in",
            url,
            "If you didn't try to sign in, ignore this email.",
          ),
          token,
        );
      },
    }),
  ],
});
