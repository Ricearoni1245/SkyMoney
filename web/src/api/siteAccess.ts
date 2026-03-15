import { apiGet, apiPost } from "./http";

export type SiteAccessStatus = {
  ok: boolean;
  enabled: boolean;
  unlocked: boolean;
};

export async function getSiteAccessStatus(): Promise<SiteAccessStatus> {
  return apiGet<SiteAccessStatus>("/site-access/status");
}

export async function unlockSiteAccess(code: string): Promise<SiteAccessStatus> {
  return apiPost<SiteAccessStatus>("/site-access/unlock", { code });
}

export async function lockSiteAccess(): Promise<SiteAccessStatus> {
  return apiPost<SiteAccessStatus>("/site-access/lock");
}
