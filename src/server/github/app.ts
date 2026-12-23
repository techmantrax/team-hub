import { App } from "@octokit/app";
import { getEnv } from "@/server/config/env";
import { AppError } from "@/server/http/errors";

const GITHUB_API = "https://api.github.com";
const API_VERSION = "2022-11-28";

let app: App | undefined;
const installationIds = new Map<string, number>();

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

export async function installationOctokitForOrg(org: string) {
  const githubApp = getApp();
  let installationId = installationIds.get(org);
  if (!installationId) {
    const { data } = await githubApp.octokit.request("GET /orgs/{org}/installation", { org });
    installationId = data.id;
    installationIds.set(org, installationId);
  }
  return githubApp.getInstallationOctokit(installationId);
}

function statusOf(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : undefined;
}

/** True if `login` is a member of `org` (public or private membership). Throws if GitHub can't answer. */
export async function isOrgMember(org: string, login: string): Promise<boolean> {
  const octokit = await installationOctokitForOrg(org);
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
