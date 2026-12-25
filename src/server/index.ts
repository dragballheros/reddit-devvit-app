import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort, reddit, context, redis, media, realtime } from '@devvit/web/server';
import { inflateSync, deflateSync } from 'node:zlib';
import {
  APP_CONFIG,
  getDemoAdminConfig,
  getSubredditLink,
  getSubredditNameFromUrl,
  isRedditHostedMediaUrl,
  isUnconfiguredAdminConfig,
  normalizeManagedSubredditName,
  normalizeSubredditName,
  sanitizeAdminConfigMedia,
  sanitizeMediaUrl,
  sanitizeWelcomeTransition,
  type AdminConfig,
  type AppConfig,
  type RealtimeNavMessage,
} from '../shared/subreddit';
import type { MenuItemRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';

const app = new Hono();

const ADMIN_POST_KEY = 'community-portal:admin-post';
const TARGET_POSTS_KEY = 'community-portal:target-posts';
const CONFIG_KEY = 'community-portal:config';
const EXAMPLE_POST_KEY = 'community-portal:example-post';
const PRESENCE_TTL_MS = 40_000;
const EXAMPLE_POST_TITLE = 'Community Navigation: tap a community to visit it';
const EXAMPLE_POST_FALLBACK = 'Community Navigation is a Safe for Work menu of related subreddits. Tap a community to visit it. Moderators of this subreddit can open Settings to change the destinations.';
const ICON_CACHE_PREFIX = 'community-portal:icon:';
const SUBREDDIT_MENU_ACTIVITY_ID = 'subreddit-menu';

type RedditPostId = `t3_${string}`;

type TargetPostRecord = { subredditName: string; postId: RedditPostId };

const toRedditPostId = (value?: unknown): RedditPostId | undefined =>
  typeof value === 'string' && /^t3_[a-z0-9]+$/i.test(value) ? value as RedditPostId : undefined;

const encodeConfig = (config: AdminConfig): string =>
  deflateSync(Buffer.from(JSON.stringify(config), 'utf8')).toString('base64');

const decodeConfig = (value: string): AdminConfig =>
  JSON.parse(inflateSync(Buffer.from(value, 'base64')).toString('utf8')) as AdminConfig;

const sanitizeLoadedConfig = (config: AdminConfig): AdminConfig => {
  const buttons = Array.isArray(config.buttons)
    ? config.buttons
        .filter((button) => button?.type === 'subreddit' && Boolean(getSubredditNameFromUrl(button.url)))
        .map((button) => ({
          ...button,
          type: 'subreddit' as const,
          url: getSubredditLink(getSubredditNameFromUrl(button.url)),
        }))
    : [];
  return sanitizeAdminConfigMedia({
    ...config,
    buttons,
    assets: config.assets ?? [],
    backgroundStyle: config.backgroundStyle === 'custom' ? 'custom' : 'petals',
  });
};

const decodeConfigFromPostData = (data: unknown): AdminConfig | undefined => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const encoded = typeof (data as Record<string, unknown>).portalConfig === 'string'
    ? (data as Record<string, unknown>).portalConfig as string
    : undefined;
  if (!encoded) return undefined;
  try {
    return sanitizeLoadedConfig(decodeConfig(encoded));
  } catch {
    return undefined;
  }
};

const getAdminConfigFromPost = async (postId?: string): Promise<AdminConfig | undefined> => {
  const redditPostId = toRedditPostId(postId);
  if (!redditPostId) return undefined;
  try {
    return decodeConfigFromPostData(await reddit.getPostData(redditPostId));
  } catch {
    return undefined;
  }
};

const getRedisConfig = async (): Promise<AdminConfig | undefined> => {
  const raw = await redis.get(CONFIG_KEY);
  if (!raw) return undefined;
  try {
    return sanitizeLoadedConfig(decodeConfig(raw));
  } catch {
    return undefined;
  }
};

const isSubredditSfw = async (subredditName: string): Promise<boolean> => {
  try {
    const subreddit = await reddit.getSubredditByName(subredditName);
    return subreddit.nsfw !== true;
  } catch (error) {
    console.warn('Could not verify subreddit safety; excluding it from navigation.', subredditName, error);
    return false;
  }
};

const filterSfwConfig = async (config: AdminConfig): Promise<AdminConfig> => {
  const names = new Set<string>();
  for (const button of config.buttons ?? []) {
    const name = getSubredditNameFromUrl(button.url);
    if (name) names.add(normalizeSubredditName(name));
  }
  for (const name of config.managedSubreddits ?? []) {
    const normalized = normalizeManagedSubredditName(name);
    if (normalized) names.add(normalized);
  }
  const checks = await Promise.all([...names].map(async (name) => [name, await isSubredditSfw(name)] as const));
  const safe = new Set(checks.filter(([, allowed]) => allowed).map(([name]) => name));
  return {
    ...config,
    buttons: (config.buttons ?? []).filter((button) => {
      const name = getSubredditNameFromUrl(button.url);
      return Boolean(name && safe.has(normalizeSubredditName(name)));
    }),
    managedSubreddits: (config.managedSubreddits ?? []).filter((name) => {
      const normalized = normalizeManagedSubredditName(name);
      return Boolean(normalized && safe.has(normalized));
    }),
  };
};

const getRuntimeConfig = async (): Promise<AdminConfig> => {
  let config: AdminConfig | undefined;
  const fromCurrentPost = await getAdminConfigFromPost(context.postId);
  if (fromCurrentPost) {
    config = fromCurrentPost;
  } else {
    const postData = context.postData;
    if (postData && typeof postData === 'object' && !Array.isArray(postData)) {
      const linkedId = toRedditPostId((postData as Record<string, unknown>).portalAdminPostId);
      config = await getAdminConfigFromPost(linkedId);
    }
    config ??= await getRedisConfig();
    if (!config) {
      const legacyAdminPostId = toRedditPostId(await redis.get(ADMIN_POST_KEY) ?? undefined);
      config = await getAdminConfigFromPost(legacyAdminPostId);
    }
    config ??= getDemoAdminConfig();
  }
  return filterSfwConfig(config);
};

const normalizeCommunityIconUrl = (value?: string): string | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'http:') parsed.protocol = 'https:';
    return sanitizeMediaUrl(parsed.toString()) ?? (isRedditHostedMediaUrl(parsed.toString()) ? parsed.toString() : undefined);
  } catch {
    return undefined;
  }
};

const getCommunityIconUrl = async (subredditName: string): Promise<string | undefined> => {
  const cacheKey = `${ICON_CACHE_PREFIX}${normalizeSubredditName(subredditName)}`;
  const cached = sanitizeMediaUrl(await redis.get(cacheKey) ?? undefined);
  if (cached) return cached;
  try {
    const subreddit = await reddit.getSubredditByName(subredditName);
    if (subreddit.nsfw) return undefined;
    const iconSource = subreddit as typeof subreddit & {
      communityIcon?: string;
      iconImg?: string;
      icon_img?: string;
    };
    const icon = normalizeCommunityIconUrl(
      subreddit.settings.communityIcon || iconSource.communityIcon || iconSource.iconImg || iconSource.icon_img,
    );
    if (!icon) return undefined;
    try {
      const uploaded = await media.upload({ url: icon, type: 'image' });
      const hosted = sanitizeMediaUrl(uploaded.mediaUrl) ?? icon;
      await redis.set(cacheKey, hosted);
      return hosted;
    } catch (error) {
      console.warn('Could not re-upload community icon; using the Reddit-hosted icon URL.', subredditName, error);
      await redis.set(cacheKey, icon);
      return icon;
    }
  } catch (error) {
    console.warn('Could not load community icon', subredditName, error);
    return undefined;
  }
};

const hydrateConfigIcons = async (config: AdminConfig): Promise<AdminConfig> => {
  const buttons = [];
  for (const button of config.buttons) {
    if (sanitizeMediaUrl(button.icon)) {
      buttons.push(button);
      continue;
    }
    const subredditName = getSubredditNameFromUrl(button.url);
    const icon = subredditName ? await getCommunityIconUrl(subredditName) : undefined;
    buttons.push(icon ? { ...button, icon } : button);
  }
  return { ...config, buttons };
};

const seedDemoConfig = async (): Promise<AdminConfig> =>
  hydrateConfigIcons(getDemoAdminConfig());

const getTargetPosts = async (): Promise<TargetPostRecord[]> => {
  const value = await redis.get(TARGET_POSTS_KEY);
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const valid: TargetPostRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const record = item as Record<string, unknown>;
      const subredditName = normalizeManagedSubredditName(record.subredditName);
      const postId = toRedditPostId(record.postId);
      if (subredditName && postId) valid.push({ subredditName, postId });
    }
    return [...new Map(valid.map((item) => [item.subredditName, item])).values()];
  } catch {
    return [];
  }
};

const saveTargetPosts = async (targets: TargetPostRecord[]) =>
  redis.set(TARGET_POSTS_KEY, JSON.stringify(targets));

const isValidAdminConfig = (value: unknown): value is AdminConfig => {
  if (!value || typeof value !== 'object') return false;
  const config = value as Partial<AdminConfig>;
  return (
    config.version === 1 &&
    Array.isArray(config.buttons) &&
    new Set(config.buttons.map((button) => button?.id)).size === config.buttons.length &&
    config.buttons.every((button) =>
      Boolean(
        button &&
        typeof button.id === 'string' &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(button.id) &&
        button.id !== SUBREDDIT_MENU_ACTIVITY_ID &&
        typeof button.label === 'string' &&
        button.label.trim().length > 0 &&
        button.type === 'subreddit' &&
        getSubredditNameFromUrl(button.url)
      )
    ) &&
    Array.isArray(config.managedSubreddits) &&
    config.managedSubreddits.every((name) => Boolean(normalizeManagedSubredditName(name)))
  );
};

const effectiveConfig = (admin?: AdminConfig): AppConfig =>
  admin
    ? {
        ...APP_CONFIG,
        welcomeGif: admin.welcomeGifVariants?.[0] ?? admin.welcomeGif,
        welcomeGifVariants: admin.welcomeGifVariants?.length
          ? admin.welcomeGifVariants
          : admin.welcomeGif
            ? [admin.welcomeGif]
            : undefined,
        welcomeGifFitByUrl: admin.welcomeGifFitByUrl,
        welcomeTransition: sanitizeWelcomeTransition(admin.welcomeTransition),
        welcomeTransitionLoop: admin.welcomeTransitionLoop === true,
        backgroundStyle: admin.backgroundStyle ?? 'petals',
        customBackground: admin.customBackground,
        buttons: admin.buttons,
      }
    : APP_CONFIG;

const DELEGATED_ADMINS_PREFIX = 'community-portal:delegated-admins:';

const getCurrentUsername = async (): Promise<string | undefined> => {
  const user =
    context.userId
      ? await reddit.getUserById(context.userId)
      : context.username
        ? await reddit.getUserByUsername(context.username)
        : undefined;
  return user?.username?.trim().toLowerCase() || context.username?.trim().toLowerCase() || undefined;
};

const resolveViewerUsername = async (): Promise<string | null> => {
  try {
    const current = (await reddit.getCurrentUsername())?.trim();
    if (current) return current;
  } catch (error) {
    console.warn('Could not read the current username', error);
  }
  try {
    if (!context.userId) return null;
    const user = await reddit.getUserById(context.userId);
    return user?.username?.trim() || null;
  } catch (error) {
    console.warn('Could not look up the viewer username', error);
    return null;
  }
};

const getDelegatedAdminsKey = (subredditName: string) =>
  `${DELEGATED_ADMINS_PREFIX}${normalizeSubredditName(subredditName)}`;

const getTopModeratorUsername = async (subredditName: string): Promise<string | undefined> => {
  const subreddit = await reddit.getSubredditByName(subredditName);
  const moderators = await subreddit.getModerators().get(1);
  return moderators[0]?.username?.trim().toLowerCase() || undefined;
};

const getDelegatedAdminUsernames = async (subredditName: string): Promise<string[]> => {
  const raw = await redis.get(getDelegatedAdminsKey(subredditName));
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const record = value as { ownerUsername?: unknown; delegates?: unknown };
    const liveOwner = await getTopModeratorUsername(subredditName);
    if (!liveOwner || record.ownerUsername !== liveOwner || !Array.isArray(record.delegates)) return [];
    return [...new Set(record.delegates.filter((name): name is string =>
      typeof name === 'string' && /^[a-z0-9_-]{1,20}$/i.test(name)
    ).map((name) => name.trim().toLowerCase()))];
  } catch {
    return [];
  }
};

const saveDelegatedAdminUsernames = async (subredditName: string, usernames: string[]) => {
  const ownerUsername = await getTopModeratorUsername(subredditName);
  if (!ownerUsername) {
    await redis.del(getDelegatedAdminsKey(subredditName));
    return;
  }
  return redis.set(getDelegatedAdminsKey(subredditName), JSON.stringify({
    ownerUsername,
    delegates: [...new Set(usernames.map((name) => name.trim().toLowerCase()))],
  }));
};

const getModeratorUsernames = async (subredditName: string): Promise<string[]> => {
  const subreddit = await reddit.getSubredditByName(subredditName);
  const moderators = await subreddit.getModerators().all();
  return [...new Set(moderators
    .map((moderator) => moderator.username?.trim().toLowerCase())
    .filter((username): username is string => Boolean(username)))];
};

const isCurrentUserModerator = async (subredditName: string): Promise<boolean> => {
  try {
    const user =
      context.userId
        ? await reddit.getUserById(context.userId)
        : context.username
          ? await reddit.getUserByUsername(context.username)
          : undefined;
    if (!user) return false;
    const permissions = await user.getModPermissionsForSubreddit(subredditName);
    return permissions.length > 0;
  } catch {
    return false;
  }
};

const isCurrentUserSubredditOwner = async (subredditName: string): Promise<boolean> => {
  try {
    const username = await getCurrentUsername();
    if (!username) return false;
    const topModerator = await getTopModeratorUsername(subredditName);
    return Boolean(topModerator && topModerator === username);
  } catch (error) {
    console.warn('Could not verify subreddit top moderator; denying owner-only action.', error);
    return false;
  }
};

/** Any current moderator of the subreddit that owns this post may configure it. */
const requireModeratorAccess = async (): Promise<boolean> => {
  const subredditName = normalizeManagedSubredditName(context.subredditName);
  if (!subredditName) return false;
  return isCurrentUserModerator(subredditName);
};

const requireAdminPanelOwner = async (): Promise<boolean> => {
  const subredditName = normalizeManagedSubredditName(context.subredditName);
  return Boolean(subredditName && await isCurrentUserSubredditOwner(subredditName));
};

const realtimeChannel = (postId?: string) =>
  postId ? `communitypro-${postId}` : undefined;

const sendRealtime = async (message: RealtimeNavMessage) => {
  const channel = realtimeChannel(context.postId);
  if (!channel) return;
  try {
    await realtime.send(channel, message);
  } catch (error) {
    console.warn('Realtime send failed', error);
  }
};

const presenceKey = (postId: string) => `community-portal:presence:${postId}`;

const readPresence = async (postId: string) => {
  const raw = await redis.hGetAll(presenceKey(postId));
  const now = Date.now();
  const names: string[] = [];
  const stale: string[] = [];
  for (const [sessionId, value] of Object.entries(raw ?? {})) {
    try {
      const parsed = JSON.parse(value) as { name?: string; at?: number };
      if (!parsed.at || now - parsed.at > PRESENCE_TTL_MS) {
        stale.push(sessionId);
        continue;
      }
      if (parsed.name) names.push(parsed.name);
    } catch {
      stale.push(sessionId);
    }
  }
  if (stale.length > 0) await redis.hDel(presenceKey(postId), stale);
  const uniqueNames = [...new Set(names)].slice(0, 8);
  return { count: names.length, names: uniqueNames };
};

const navigationPostData = (config: AdminConfig) => ({
  portalConfig: encodeConfig(config),
  updatedAt: Date.now(),
});

const createNavigationPost = async (subredditName: string, config?: AdminConfig) => {
  const base = config ?? await getRuntimeConfig();
  const saved = isUnconfiguredAdminConfig(base) ? await seedDemoConfig() : await hydrateConfigIcons(base);
  const encoded = encodeConfig(saved);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: EXAMPLE_POST_TITLE,
    entry: 'default',
    postData: encoded.length <= 1800 ? navigationPostData(saved) : { updatedAt: Date.now() },
    textFallback: {
      text: EXAMPLE_POST_FALLBACK,
    },
    styles: {
      backgroundColor: '#070014FF',
      backgroundColorDark: '#070014FF',
    },
  });
  await redis.set(EXAMPLE_POST_KEY, post.id);
  await redis.set(CONFIG_KEY, encodeConfig(saved));
  return post;
};

const ensureExamplePost = async (subredditName: string) => {
  const existingId = toRedditPostId(await redis.get(EXAMPLE_POST_KEY) ?? undefined);
  if (existingId) {
    try {
      const existing = await reddit.getPostById(existingId);
      if (normalizeSubredditName(existing.subredditName) === normalizeSubredditName(subredditName)) {
        const current = await getAdminConfigFromPost(existingId) ?? await getRedisConfig();
        if (isUnconfiguredAdminConfig(current)) {
          const seeded = await seedDemoConfig();
          const encoded = encodeConfig(seeded);
          await redis.set(CONFIG_KEY, encoded);
          if (encoded.length <= 1800) await existing.setPostData(navigationPostData(seeded));
        }
        return existing;
      }
    } catch {
      // Recreate a missing or deleted example post.
    }
  }
  const existingConfig = await getRedisConfig();
  return createNavigationPost(
    subredditName,
    isUnconfiguredAdminConfig(existingConfig) ? await seedDemoConfig() : existingConfig,
  );
};

app.get('/api/runtime-config', async (c) => {
  try {
    const loadedConfig = await getRuntimeConfig();
    const adminConfig = await hydrateConfigIcons(loadedConfig);
    const subredditName = context.subredditName?.trim() || null;
    const isModerator = subredditName ? await isCurrentUserModerator(subredditName) : false;
    const presence = context.postId ? await readPresence(context.postId) : { count: 0, names: [] };
    const communityIcon = subredditName ? await getCommunityIconUrl(subredditName) ?? null : null;
    return c.json({
      config: effectiveConfig(adminConfig),
      adminPostId: context.postId ?? null,
      isModerator,
      presence,
      channel: realtimeChannel(context.postId) ?? null,
      username: await resolveViewerUsername(),
      subredditName,
      communityIcon,
    });
  } catch (error) {
    console.error('Failed to load runtime community navigation config', error);
    return c.json({ config: APP_CONFIG, adminPostId: null, isModerator: false, presence: { count: 0, names: [] }, channel: null, username: null, subredditName: context.subredditName?.trim() || null, communityIcon: null });
  }
});

app.get('/api/admin/config', async (c) => {
  try {
    if (!(await requireModeratorAccess())) {
      return c.json({ error: 'Moderator access is required to open settings.' }, 403);
    }
    const config = await getRuntimeConfig();
    const subredditName = normalizeManagedSubredditName(context.subredditName)!;
    const isOwner = await isCurrentUserSubredditOwner(subredditName);
    return c.json({
      config,
      targets: await getTargetPosts(),
      adminPostId: context.postId,
      accessLevel: isOwner ? 'topModerator' : 'moderator',
      canManageAccess: isOwner,
    });
  } catch (error) {
    console.error('Failed to load admin config', error);
    return c.json({ error: 'Failed to load admin configuration.' }, 500);
  }
});

app.get('/api/admin/access', async (c) => {
  try {
    if (!(await requireAdminPanelOwner())) {
      return c.json({ error: 'Only this subreddit’s top moderator can manage admin access.' }, 403);
    }
    const subredditName = normalizeManagedSubredditName(context.subredditName)!;
    const [moderators, storedDelegates] = await Promise.all([
      getModeratorUsernames(subredditName),
      getDelegatedAdminUsernames(subredditName),
    ]);
    const currentSet = new Set(moderators);
    const delegates = storedDelegates.filter((username) => currentSet.has(username));
    if (delegates.length !== storedDelegates.length) {
      await saveDelegatedAdminUsernames(subredditName, delegates);
    }
    return c.json({ moderators, delegates, scannedAt: Date.now() });
  } catch (error) {
    console.error('Failed to scan subreddit moderator team', error);
    return c.json({ error: 'Could not verify the live moderator team. No access changes were made.' }, 502);
  }
});

app.post('/api/admin/access', async (c) => {
  try {
    if (!(await requireAdminPanelOwner())) {
      return c.json({ error: 'Only this subreddit’s top moderator can grant or revoke admin access.' }, 403);
    }
    const payload = await c.req.json<{ username?: string; granted?: boolean }>();
    const username = typeof payload.username === 'string' ? payload.username.trim().replace(/^u\//i, '').toLowerCase() : '';
    if (!/^[a-z0-9_-]{1,20}$/i.test(username) || typeof payload.granted !== 'boolean') {
      return c.json({ error: 'Choose a valid moderator and grant or revoke access.' }, 400);
    }
    const subredditName = normalizeManagedSubredditName(context.subredditName)!;
    const moderators = await getModeratorUsernames(subredditName);
    if (!moderators.includes(username)) {
      const current = (await getDelegatedAdminUsernames(subredditName)).filter((name) => name !== username);
      await saveDelegatedAdminUsernames(subredditName, current);
      return c.json({ error: 'That account is not currently a moderator. Access was not granted.' }, 409);
    }
    const current = await getDelegatedAdminUsernames(subredditName);
    const next = payload.granted
      ? [...new Set([...current, username])]
      : current.filter((name) => name !== username);
    await saveDelegatedAdminUsernames(subredditName, next);
    return c.json({ ok: true, username, granted: payload.granted, delegates: next });
  } catch (error) {
    console.error('Failed to update delegated moderator access', error);
    return c.json({ error: 'Could not verify the live moderator team. No access changes were made.' }, 502);
  }
});

app.get('/api/moderator-status', async (c) => {
  try {
    const subredditName = context.subredditName;
    if (!subredditName) {
      return c.json({ isModerator: false });
    }

    return c.json({
      isModerator: await isCurrentUserModerator(subredditName),
    });
  } catch (error) {
    console.error('Failed to determine moderator status', error);
    return c.json({ isModerator: false });
  }
});

app.post('/api/presence', async (c) => {
  try {
    const postId = toRedditPostId(context.postId);
    if (!postId) return c.json({ count: 0, names: [] });
    const payload = await c.req.json<{ sessionId?: string }>().catch(() => ({ sessionId: undefined }));
    const sessionId = typeof payload.sessionId === 'string' && /^[a-z0-9-]{8,80}$/i.test(payload.sessionId)
      ? payload.sessionId
      : undefined;
    if (!sessionId) return c.json({ error: 'Invalid presence session.' }, 400);
    const name = (context.username ?? 'traveler').slice(0, 20);
    await redis.hSet(presenceKey(postId), {
      [sessionId]: JSON.stringify({ name, at: Date.now() }),
    });
    await redis.expire(presenceKey(postId), 120);
    const presence = await readPresence(postId);
    await sendRealtime({ type: 'presence', ...presence });
    return c.json(presence);
  } catch (error) {
    console.error('Failed to update presence', error);
    return c.json({ count: 0, names: [] });
  }
});

app.post('/api/activity', async (c) => {
  try {
    const payload = await c.req.json<{ buttonId?: string }>().catch(() => ({ buttonId: undefined }));
    const buttonId = typeof payload.buttonId === 'string' ? payload.buttonId : '';
    const config = await getRuntimeConfig();
    const label = buttonId === SUBREDDIT_MENU_ACTIVITY_ID
      ? 'Subreddit Menu'
      : config.buttons.find((button) =>
          button.id === buttonId &&
          button.enabled !== false &&
          button.type === 'subreddit' &&
          Boolean(getSubredditNameFromUrl(button.url))
        )?.label;
    if (!label) return c.json({ error: 'Unknown navigation button.' }, 400);
    const name = (context.username ?? 'traveler').slice(0, 20);
    await sendRealtime({ type: 'activity', name, label: label.trim().slice(0, 40) });
    return c.json({ ok: true });
  } catch (error) {
    console.error('Failed to publish activity', error);
    return c.json({ ok: false });
  }
});

app.post('/api/admin/save', async (c) => {
  try {
    if (!(await requireModeratorAccess())) {
      return c.json({ error: 'Moderator access is required to save settings.' }, 403);
    }
    const payload = await c.req.json<{ config: AdminConfig }>();
    if (!isValidAdminConfig(payload.config)) return c.json({ error: 'Invalid admin configuration.' }, 400);

    const config: AdminConfig = sanitizeAdminConfigMedia({
      ...payload.config,
      buttons: payload.config.buttons.map((button) => ({
        ...button,
        type: 'subreddit',
        url: getSubredditLink(getSubredditNameFromUrl(button.url)),
      })),
      managedSubreddits: [...new Set(payload.config.managedSubreddits.map((name) => normalizeManagedSubredditName(name)!))],
    });
    const unsafeSubreddits = new Set<string>();
    for (const button of config.buttons) {
      const name = getSubredditNameFromUrl(button.url);
      if (name && !(await isSubredditSfw(name))) unsafeSubreddits.add(name);
    }
    for (const name of config.managedSubreddits) {
      if (!(await isSubredditSfw(name))) unsafeSubreddits.add(name);
    }
    if (unsafeSubreddits.size > 0) {
      return c.json({
        error: `Only verified Safe for Work subreddits can be used. Remove or replace: ${[...unsafeSubreddits].map((name) => `r/${name}`).join(', ')}.`,
      }, 400);
    }
    const encoded = encodeConfig(config);
    if (encoded.length > 1800) {
      return c.json({ error: 'Configuration is too large for Reddit post data. Remove unused assets or buttons.' }, 400);
    }

    await redis.set(CONFIG_KEY, encoded);
    const currentPostId = toRedditPostId(context.postId);
    if (currentPostId) {
      const currentPost = await reddit.getPostById(currentPostId);
      if (normalizeSubredditName(currentPost.subredditName) !== normalizeSubredditName(context.subredditName)) {
        return c.json({ error: 'This post does not belong to the current subreddit.' }, 403);
      }
      await currentPost.setPostData(navigationPostData(config));
    }

    const existing = await getTargetPosts();
    const bySub = new Map(existing.map((item) => [item.subredditName.toLowerCase(), item]));
    const results: Array<{ subredditName: string; status: string; postId?: string; error?: string }> = [];

    for (const subredditName of config.managedSubreddits) {
      try {
        if (!(await isCurrentUserModerator(subredditName))) {
          results.push({ subredditName, status: 'not-moderator', error: 'You are not a moderator there.' });
          continue;
        }
        const current = bySub.get(subredditName.toLowerCase());
        if (current) {
          try {
            const post = await reddit.getPostById(current.postId);
            if (normalizeSubredditName(post.subredditName) !== normalizeSubredditName(subredditName)) {
              results.push({
                subredditName,
                status: 'error',
                error: 'Stored post belongs to a different subreddit. No changes were made.',
              });
              continue;
            }
            await post.setPostData({
              ...navigationPostData(config),
              ...(currentPostId ? { portalAdminPostId: currentPostId } : {}),
            });
            results.push({ subredditName, status: 'updated', postId: current.postId });
          } catch (error) {
            console.warn('Managed navigation post is stale; recreating it.', current.postId, error);
            const post = await reddit.submitCustomPost({
              subredditName,
              title: EXAMPLE_POST_TITLE,
              entry: 'default',
              postData: {
                ...navigationPostData(config),
                ...(currentPostId ? { portalAdminPostId: currentPostId } : {}),
              },
            });
            bySub.set(subredditName.toLowerCase(), { subredditName, postId: post.id });
            results.push({ subredditName, status: 'created', postId: post.id });
          }
        } else {
          const post = await reddit.submitCustomPost({
            subredditName,
            title: EXAMPLE_POST_TITLE,
            entry: 'default',
            postData: {
              ...navigationPostData(config),
              ...(currentPostId ? { portalAdminPostId: currentPostId } : {}),
            },
          });
          bySub.set(subredditName.toLowerCase(), { subredditName, postId: post.id });
          results.push({ subredditName, status: 'created', postId: post.id });
        }
      } catch (error) {
        console.error('Failed to sync subreddit', subredditName, error);
        results.push({ subredditName, status: 'error', error: 'App installation or permission is missing.' });
      }
    }

    const nextTargets = [...bySub.values()].filter((item) =>
      config.managedSubreddits.some((name) => name.toLowerCase() === item.subredditName.toLowerCase())
    );
    await saveTargetPosts(nextTargets);
    await sendRealtime({ type: 'config-updated', updatedAt: Date.now() });
    return c.json({ ok: true, config, targets: nextTargets, results });
  } catch (error) {
    console.error('Failed to save admin config', error);
    return c.json({ error: 'Failed to save and apply the configuration.' }, 500);
  }
});


const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ASSET_MAX_BYTES = 20 * 1024 * 1024;
const ASSET_CHUNK_MAX_BYTES = 1.5 * 1024 * 1024;
const ASSET_UPLOAD_TTL_SECONDS = 15 * 60;

const getAssetUploadKey = (uploadId: string) => {
  const userKey = String(context.userId ?? context.username ?? 'anonymous').replace(/[^a-zA-Z0-9:_-]/g, '_');
  return `community-portal:asset-upload:${userKey}:${uploadId}`;
};

const isUploadId = (value?: string): boolean =>
  typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);

app.post('/api/admin/upload-asset/chunk', async (c) => {
  try {
    if (!(await requireModeratorAccess())) {
      return c.json({ error: 'Moderator access is required to upload media.' }, 403);
    }

    const payload = await c.req.json<{
      uploadId?: string;
      index?: number;
      totalChunks?: number;
      totalBytes?: number;
      type?: 'image' | 'gif';
      mimeType?: string;
      data?: string;
    }>();
    const uploadId = payload.uploadId;
    if (typeof uploadId !== 'string' || !isUploadId(uploadId) || !Number.isInteger(payload.index) || !Number.isInteger(payload.totalChunks) || !Number.isInteger(payload.totalBytes) || !payload.data) {
      return c.json({ error: 'Invalid upload chunk.' }, 400);
    }

    const index = payload.index as number;
    const totalChunks = payload.totalChunks as number;
    const totalBytes = payload.totalBytes as number;
    const mediaType = payload.type === 'gif' || payload.type === 'image' ? payload.type : undefined;
    const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType : '';
    if (!mediaType || !/^image\/(?:png|jpeg|webp|gif)$/i.test(mimeType)) {
      return c.json({ error: 'Unsupported image type.' }, 400);
    }
    if (totalBytes <= 0 || totalBytes > ASSET_MAX_BYTES || totalChunks < 1 || totalChunks > 32 || index < 0 || index >= totalChunks) {
      return c.json({ error: 'Asset exceeds Reddit\'s 20 MB media limit.' }, 413);
    }
    if ((mediaType === 'gif') !== (mimeType.toLowerCase() === 'image/gif')) {
      return c.json({ error: 'Media type does not match the uploaded file.' }, 400);
    }

    const match = payload.data.match(/^[A-Za-z0-9+/=]+$/);
    if (!match) return c.json({ error: 'Invalid upload chunk encoding.' }, 400);
    const padding = payload.data.endsWith('==') ? 2 : payload.data.endsWith('=') ? 1 : 0;
    const byteLength = Math.floor((payload.data.length * 3) / 4) - padding;
    if (byteLength <= 0 || byteLength > ASSET_CHUNK_MAX_BYTES) {
      return c.json({ error: 'Upload chunk is too large.' }, 413);
    }

    const key = getAssetUploadKey(uploadId);
    const existingMeta = await redis.hGet(key, '_meta');
    const meta = JSON.stringify({ totalChunks, totalBytes, type: mediaType, mimeType });
    if (existingMeta && existingMeta !== meta) {
      return c.json({ error: 'Upload session metadata changed.' }, 409);
    }

    await redis.hSet(key, {
      _meta: existingMeta ?? meta,
      [String(index)]: payload.data,
    });
    await redis.expire(key, ASSET_UPLOAD_TTL_SECONDS);

    return c.json({ ok: true, index, totalChunks });
  } catch (error) {
    console.error('Failed to receive asset upload chunk', error);
    return c.json({ error: 'Failed to receive the upload chunk.' }, 500);
  }
});

app.post('/api/admin/upload-asset/finalize', async (c) => {
  try {
    if (!(await requireModeratorAccess())) {
      return c.json({ error: 'Moderator access is required to upload media.' }, 403);
    }

    const payload = await c.req.json<{ uploadId?: string }>();
    const uploadId = payload.uploadId;
    if (typeof uploadId !== 'string' || !isUploadId(uploadId)) {
      return c.json({ error: 'Invalid upload session.' }, 400);
    }

    const key = getAssetUploadKey(uploadId);
    const rawMeta = await redis.hGet(key, '_meta');
    if (!rawMeta) return c.json({ error: 'Upload session expired. Please upload the asset again.' }, 410);

    const meta = JSON.parse(rawMeta) as { totalChunks: number; totalBytes: number; type: 'image' | 'gif'; mimeType: string };
    if (!Number.isInteger(meta.totalChunks) || meta.totalChunks < 1 || meta.totalChunks > 32 || meta.totalBytes <= 0 || meta.totalBytes > ASSET_MAX_BYTES) {
      await redis.del(key);
      return c.json({ error: 'Invalid upload session.' }, 400);
    }

    const parts: Buffer[] = [];
    let totalBytes = 0;
    for (let index = 0; index < meta.totalChunks; index += 1) {
      const part = await redis.hGet(key, String(index));
      if (!part) return c.json({ error: `Upload is incomplete. Missing chunk ${index + 1} of ${meta.totalChunks}.` }, 409);
      try {
        const bytes = Buffer.from(part, 'base64');
        if (bytes.length === 0) return c.json({ error: `Upload chunk ${index + 1} is empty or invalid.` }, 400);
        parts.push(bytes);
        totalBytes += bytes.length;
      } catch {
        return c.json({ error: `Upload chunk ${index + 1} is invalid.` }, 400);
      }
    }

    if (totalBytes !== meta.totalBytes) {
      await redis.del(key);
      return c.json({ error: 'Uploaded data size does not match the upload metadata.' }, 400);
    }

    const combined = Buffer.concat(parts, totalBytes);
    const dataUrl = `data:${meta.mimeType};base64,${combined.toString('base64')}`;
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const uploaded = await media.upload({ url: dataUrl, type: meta.type });
        if (uploaded.mediaUrl) {
          await redis.del(key);
          return c.json({ url: uploaded.mediaUrl, type: meta.type });
        }
        lastError = new Error('Reddit did not return a media URL.');
      } catch (error) {
        lastError = error;
        console.warn(`Asset media upload attempt ${attempt} failed`, error);
      }
      if (attempt < 3) await sleep(attempt * 2000);
    }

    throw lastError instanceof Error ? lastError : new Error('Reddit media upload failed.');
  } catch (error) {
    console.error('Failed to finalize admin asset upload', error);
    const message = error instanceof Error ? error.message : 'Reddit could not finish the image upload.';
    return c.json({ error: `Reddit media upload failed after 3 attempts: ${message}` }, 502);
  }
});

app.post('/api/admin/upload-asset', async (c) => {
  try {
    if (!(await requireModeratorAccess())) {
      return c.json({ error: 'Moderator access is required to upload media.' }, 403);
    }

    const payload = await c.req.json<{ dataUrl?: string; type?: 'image' | 'gif' }>();
    const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl : '';
    const mediaType = payload.type === 'gif' || payload.type === 'image' ? payload.type : undefined;
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);

    if (!mediaType || !match) {
      return c.json({ error: 'Invalid image data.' }, 400);
    }

    const base64 = match[2];
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
    const byteLength = Math.floor((base64.length * 3) / 4) - padding;
    if (byteLength > ASSET_MAX_BYTES) {
      return c.json({ error: 'Reddit media uploads are limited to 20 MB.' }, 413);
    }

    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const uploaded = await media.upload({ url: dataUrl, type: mediaType });
        if (uploaded.mediaUrl) {
          return c.json({ url: uploaded.mediaUrl, type: mediaType });
        }
        lastError = new Error('Reddit did not return a media URL.');
      } catch (error) {
        lastError = error;
        console.warn(`Asset media upload attempt ${attempt} failed`, error);
      }

      if (attempt < 3) await sleep(attempt * 2000);
    }

    throw lastError instanceof Error ? lastError : new Error('Reddit media upload failed.');
  } catch (error) {
    console.error('Failed to upload admin asset to Reddit Media API after retries', error);
    const message = error instanceof Error ? error.message : 'Reddit could not finish the image upload.';
    return c.json({ error: `Reddit media upload failed after 3 attempts: ${message}` }, 502);
  }
});

app.post('/api/moderator/create-post', async (c) => {
  try {
    const subredditName = context.subredditName;
    if (!subredditName || !(await isCurrentUserModerator(subredditName))) {
      return c.json({ error: 'Moderator access is required.' }, 403);
    }

    const post = await createNavigationPost(subredditName);
    return c.json({
      permalink: post.permalink,
    });
  } catch (error) {
    console.error('Failed to create moderator navigation post', error);
    return c.json(
      { error: 'Failed to create the custom post. Check the app account permissions.' },
      500
    );
  }
});

app.post('/internal/menu/create-post', async (c) => {
  try {
    await c.req.json<MenuItemRequest>().catch(() => ({}));
    const { subredditName } = context;

    if (!subredditName) {
      return c.json<UiResponse>({
        showToast: 'Reddit did not provide the subreddit context. Please try again.',
      });
    }
    if (!(await isCurrentUserModerator(subredditName))) {
      return c.json<UiResponse>({ showToast: 'Moderator access is required.' });
    }

    const post = await ensureExamplePost(subredditName);
    return c.json<UiResponse>({
      showToast: `Example post ready: ${post.permalink}`,
    });
  } catch (error) {
    console.error('Failed to create example post from subreddit menu:', error);
    return c.json<UiResponse>({
      showToast: 'Failed to create the example post. Please try again.',
    });
  }
});

const handleInstallOrUpgrade = async (c: { req: { json: <T>() => Promise<T> }; json: (body: TriggerResponse, status?: number) => Response }) => {
  try {
    await c.req.json().catch(() => ({}));
    const { subredditName } = context;
    if (!subredditName) {
      return c.json({}, 200);
    }
    await ensureExamplePost(subredditName);
    return c.json({}, 200);
  } catch (error) {
    console.error('Failed to create the example post on install/upgrade', error);
    return c.json({}, 200);
  }
};

app.post('/internal/triggers/on-app-install', handleInstallOrUpgrade);
app.post('/internal/triggers/on-app-upgrade', handleInstallOrUpgrade);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
