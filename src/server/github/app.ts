import { App } from "@octokit/app";
import { getEnv } from "@/server/config/env";
import { AppError } from "@/server/http/errors";

const GITHUB_API = "https://api.github.com";
const API_VERSION = "2022-11-28";

let app: App | undefined;

/** Where the app is installed: an organization, or a personal account (e.g. jkarthikeya56). */
export type Installation = { id: number; kind: "org" | "user" };
const installations = new Map<string, Installation>();

function getApp(): App {
  if (!app) {
    const env = getEnv();
    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY) {
      throw new AppError(500, "GITHUB_APP_NOT_CONFIGURED", "GitHub App ID or private key is missing.");
    }
    app = new App({ appId: env.GITHUB_APP_ID, privateKey: env.GITHUB_APP_PRIVATE_KEY });
  }
  return app;
}

/**
 * Finds the app's installation on `account` (GITHUB_ORG): first as an organization,
 * then, if GitHub answers 404, as a personal account. Cached per account.
 */
export async function findInstallation(account: string): Promise<Installation> {
  const key = account.toLowerCase();
  const cached = installations.get(key);
  if (cached) return cached;
  const githubApp = getApp();
  let found: Installation;
  try {
    const { data } = await githubApp.octokit.request("GET /orgs/{org}/installation", { org: account });
    found = { id: data.id, kind: "org" };
  } catch (error) {
    if (statusOf(error) !== 404) throw error;
    try {
      const { data } = await githubApp.octokit.request("GET /users/{username}/installation", { username: account });
      found = { id: data.id, kind: "user" };
    } catch (inner) {
      if (statusOf(inner) === 404) {
        throw new AppError(502, "GITHUB_APP_NOT_INSTALLED", `The GitHub App is not installed on ${account}.`);
      }
      throw inner;
    }
  }
  installations.set(key, found);
  return found;
}

export async function installationOctokitForOrg(account: string) {
  const installation = await findInstallation(account);
  return getApp().getInstallationOctokit(installation.id);
}

/** Test helper: forget the cached app and installations. */
export function resetGitHubAppForTests(): void {
  app = undefined;
  installations.clear();
}

function statusOf(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined;
}

/**
 * True if `login` is a member of `org` (public or private membership). On a personal
 * account the only "member" is the account itself. Throws if GitHub can't answer.
 */
export async function isOrgMember(org: string, login: string): Promise<boolean> {
  const installation = await findInstallation(org);
  if (installation.kind === "user") return login.toLowerCase() === org.toLowerCase();
  const octokit = await getApp().getInstallationOctokit(installation.id);
  try {
    const response = await octokit.request("GET /orgs/{org}/members/{username}", { org, username: login });
    return (response.status as number) === 204;
  } catch (error) {
    if (statusOf(error) === 404) return false;
    throw error;
  }
}

export type GitHubUser = { id: number; login: string; name: string | null; avatarUrl: string | null };

/** Reads the signed-in user's own profile with their OAuth token (used once, at sign-in). */
export async function fetchGitHubUser(accessToken: string): Promise<GitHubUser> {
  const response = await fetch(`${GITHUB_API}/user`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
      "User-Agent": "team-hub",
    },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new AppError(502, "GITHUB_UNAVAILABLE", `GitHub /user returned ${response.status}.`);
  }
  const body = (await response.json()) as { id: number; login: string; name?: string | null; avatar_url?: string | null };
  return { id: body.id, login: body.login, name: body.name ?? null, avatarUrl: body.avatar_url ?? null };
}
