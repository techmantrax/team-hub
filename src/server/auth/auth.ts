import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { ObjectId } from "mongodb";
import { getEnv } from "@/server/config/env";
import { getDb, getMongoClient } from "@/server/db/mongo";
import { fetchGitHubUser, isOrgMember } from "@/server/github/app";
import { logger } from "@/server/log/logger";
import { acceptInvitation, findLiveInvitation, isRemovedFromWorkspace } from "@/server/people/invitations.service";
import { recordSignIn } from "@/server/people/people.service";
import { githubAccountEmail } from "@/server/auth/github-email";
import { checkSignIn, type GitHubAccount } from "@/server/auth/sign-in-check";
import { PRODUCT_NAME } from "@/lib/brand";

function userIdFilter(authUserId: string) {
  return ObjectId.isValid(authUserId) ? { $in: [new ObjectId(authUserId), authUserId] } : authUserId;
}

async function findGitHubAccount(authUserId: string): Promise<GitHubAccount | null> {
  const account = await getDb()
    .collection("account")
    .findOne({ providerId: "github", userId: userIdFilter(authUserId) });
  if (!account) return null;
  return { accountId: String(account.accountId), accessToken: (account.accessToken as string | undefined) ?? null };
}

async function clearAccountTokens(authUserId: string): Promise<void> {
  await getDb()
    .collection("account")
    .updateMany(
      { providerId: "github", userId: userIdFilter(authUserId) },
      { $unset: { accessToken: "", refreshToken: "", idToken: "" } },
    );
}

function createAuth() {
  const env = getEnv();
  if (!env.GITHUB_APP_CLIENT_ID || !env.GITHUB_APP_CLIENT_SECRET) {
    throw new Error("GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET are required for sign-in");
  }
  return betterAuth({
    appName: PRODUCT_NAME,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(getDb(), { client: getMongoClient() }),
    socialProviders: {
      github: {
        clientId: env.GITHUB_APP_CLIENT_ID,
        clientSecret: env.GITHUB_APP_CLIENT_SECRET,
        // A private GitHub email must not block sign-in: see githubAccountEmail.
        mapProfileToUser: (profile) => ({ email: githubAccountEmail(profile) }),
      },
    },
    // Shared across serverless instances (database storage). Sign-in starts are limited harder.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: { "/sign-in/social": { window: 60, max: 10 } },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    onAPIError: { errorURL: `${env.BETTER_AUTH_URL}/login` },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            await checkSignIn(session.userId, {
              findGitHubAccount,
              clearAccountTokens,
              fetchGitHubUser,
              isOrgMember,
              recordSignIn,
              findInvitation: findLiveInvitation,
              acceptInvitation,
              isRemoved: isRemovedFromWorkspace,
              org: env.GITHUB_ORG,
              bootstrapAdmins: env.BOOTSTRAP_ADMIN_LOGINS,
              log: logger,
            });
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let auth: Auth | undefined;

/** Built on first use so `next build` does not need secrets. */
export function getAuth(): Auth {
  if (!auth) auth = createAuth();
  return auth;
}
