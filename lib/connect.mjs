// Facebook login → every Instagram account linked to a Page you manage.
// Page tokens made from a long-lived user token do not expire.
import { loadConfig, saveConfig, log } from "./util.mjs";
import { graph, API } from "./instagram.mjs";

export const SCOPES = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement", "business_management"];

// configId: a Facebook Login for Business configuration (it holds the permissions);
// without one the plain permission list is asked for.
export function loginUrl(appId, redirectUri, state, configId) {
  const u = new URL(`https://www.facebook.com/${API}/dialog/oauth`);
  const q = { client_id: appId, redirect_uri: redirectUri, state, response_type: "code" };
  if (configId) q.config_id = configId; else q.scope = SCOPES.join(",");
  u.search = new URLSearchParams(q);
  return u.href;
}

async function tokenCall(params) {
  const u = new URL(`https://graph.facebook.com/${API}/oauth/access_token`);
  u.search = new URLSearchParams(params);
  const r = await fetch(u).then((x) => x.json());
  if (r.error) throw new Error(r.error.message);
  return r.access_token;
}

export async function codeToUserToken(code, redirectUri) {
  const { appId, appSecret } = loadConfig().facebook;
  return tokenCall({ client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code });
}

// Every Page the user token can reach, with its Instagram account (if any).
async function listPages(userToken) {
  const found = [], noIg = [];
  let next = "me/accounts?fields=name,access_token,instagram_business_account{id,username}&limit=100";
  while (next) {
    const r = await graph("GET", next, userToken);
    for (const p of r.data || []) {
      const ig = p.instagram_business_account;
      if (!ig) { noIg.push(p.name); continue; }
      found.push({ username: ig.username, igUserId: ig.id, pageToken: p.access_token, page: p.name });
    }
    next = r.paging?.cursors?.after && r.paging.next
      ? `me/accounts?fields=name,access_token,instagram_business_account{id,username}&limit=100&after=${r.paging.cursors.after}` : null;
  }
  return { found, noIg };
}

// Called by the robot every 30 minutes: an Instagram account linked to a Page after the
// last Connect shows up by itself (the login config covers "all current and future Pages").
// Adds only; disconnecting stays a panel action.
export async function refreshAccounts(cfg) {
  const token = cfg.facebook?.userToken;
  if (!token) return [];
  const { found } = await listPages(token);
  const added = [], skip = new Set(cfg.facebook.disconnected || []);
  for (const a of found) {
    if (cfg.facebook.igAccounts[a.username] || skip.has(a.username)) continue;
    cfg.facebook.igAccounts[a.username] = { igUserId: a.igUserId, pageToken: a.pageToken, page: a.page };
    added.push(a.username);
  }
  if (added.length) {
    const fresh = loadConfig(); // keep panel edits made meanwhile
    for (const u of added) fresh.facebook.igAccounts[u] = cfg.facebook.igAccounts[u];
    saveConfig(fresh);
    const known = new Set((cfg.accounts || []).map((x) => x.handle));
    log(`new Instagram accounts found: ${added.map((u) => "@" + u + (known.has(u) ? "" : " (not in the account list yet: add it in the panel)")).join(", ")}`);
  }
  return added;
}

export async function linkAccounts(shortUserToken) {
  const cfg = loadConfig();
  const { appId, appSecret } = cfg.facebook;
  const userToken = await tokenCall({ grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: shortUserToken });
  const { found: pages, noIg } = await listPages(userToken);
  const found = [];
  for (const a of pages) {
    cfg.facebook.igAccounts[a.username] = { igUserId: a.igUserId, pageToken: a.pageToken, page: a.page };
    found.push(a.username);
  }
  // an explicit Connect brings back accounts disconnected in the panel
  cfg.facebook.disconnected = (cfg.facebook.disconnected || []).filter((u) => !found.includes(u));
  // The long-lived user token (~60 days): Meta's Reels sample creates, uploads and
  // publishes with it; Page tokens alone failed the upload of reels over ~45 s.
  cfg.facebook.userToken = userToken;
  cfg.facebook.userTokenSavedAt = new Date().toISOString();
  saveConfig(cfg);
  log(`connected Instagram accounts: ${found.map((u) => "@" + u).join(", ") || "none"}`);
  return { found, noIg };
}
