import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { redisStorage } from "@better-auth/redis-storage";
import { clientPromise } from "./db";
import { sendEmail } from "./email";
import { redis } from "./redis";

const client = await clientPromise
const db = client.db("ai_chatbot");


export const auth = betterAuth({
  database: mongodbAdapter(db, { client }),

  secondaryStorage: redisStorage({
    client: redis,
    keyPrefix: "auth-session:"
  }),

  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Reset your password",
        html: `<p>Click the link to reset your password: <a href="${url}">${url}</a></p>`,
      });
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Verify your email address",
        html: `<p>Click the link to verify your email: <a href="${url}">${url}</a></p>`,
      });
    },
  },

  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },

  plugins: [
    // Guests are real users flagged `isAnonymous`, so chats and projects work for them unchanged.
    anonymous({
      generateName: () => "Guest",
      // When a guest signs in or signs up, their chats and projects move to the account.
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        const from = { userId: anonymousUser.user.id };
        const to = { $set: { userId: newUser.user.id } };
        await Promise.all([
          db.collection("conversation").updateMany(from, to),
          db.collection("project").updateMany(from, to),
        ]);
      },
    }),
    // Must stay last: lets server actions set the session cookie.
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
