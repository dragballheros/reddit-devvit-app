export type PortalAsset = {
  background?: string;
  backgroundGradient?: string;
  labelFont?: string;
  labelSize?: string;
  labelColor?: string;
  labelWeight?: number;
  icon?: string;
  accent?: string;
};

export type ManagedButtonType = 'subreddit';

export type ManagedButton = {
  id: string;
  label: string;
  type: ManagedButtonType;
  url?: string;
  icon?: string;
  background?: string;
  backgroundGradient?: string;
  accent?: string;
  labelFont?: string;
  labelSize?: string;
  labelColor?: string;
  labelWeight?: number;
  backgroundPositionX?: number;
  backgroundPositionY?: number;
  backgroundScale?: number;
  enabled?: boolean;
};

export type ManagedAsset = { id: string; name: string; url: string; type: 'image' | 'gif' };

export type WelcomeGifFit = 'natural' | 'canvas';
export type BackgroundStyle = 'petals' | 'custom';
export type WelcomeTransition = 'default' | 'fire' | 'water' | 'petals' | 'light' | 'random';
export type WelcomeEffectName = Exclude<WelcomeTransition, 'default' | 'random'>;

export const WELCOME_TRANSITIONS: WelcomeTransition[] = ['default', 'fire', 'water', 'petals', 'light', 'random'];
export const WELCOME_EFFECTS: WelcomeEffectName[] = ['fire', 'water', 'petals', 'light'];

export const sanitizeWelcomeTransition = (value: unknown): WelcomeTransition => {
  if (value === 'glass') return 'default';
  return typeof value === 'string' && (WELCOME_TRANSITIONS as string[]).includes(value)
    ? value as WelcomeTransition
    : 'default';
};

export const resolveWelcomeEffect = (transition: WelcomeTransition | string, random: () => number = Math.random): WelcomeEffectName | 'default' => {
  const sanitized = sanitizeWelcomeTransition(transition);
  if (sanitized === 'random') return WELCOME_EFFECTS[Math.floor(random() * WELCOME_EFFECTS.length)] ?? 'fire';
  if (sanitized === 'default') return 'default';
  return sanitized;
};

export type AdminConfig = {
  version: 1;
  welcomeGif?: string;
  welcomeGifVariants?: string[];
  welcomeGifFitByUrl?: Record<string, WelcomeGifFit>;
  welcomeTransition?: WelcomeTransition;
  welcomeTransitionLoop?: boolean;
  backgroundStyle?: BackgroundStyle;
  customBackground?: string;
  buttons: ManagedButton[];
  managedSubreddits: string[];
  assets: ManagedAsset[];
};

export type AppConfig = {
  introGifDesktop: string;
  introGifDesktopVariants?: string[];
  menuGifDesktop: string;
  introGifMobile: string;
  introGifMobileVariants?: string[];
  menuGifMobile: string;
  introGifFit: 'contain' | 'cover';
  welcomeGif?: string;
  welcomeGifVariants?: string[];
  welcomeGifFitByUrl?: Record<string, WelcomeGifFit>;
  welcomeTransition?: WelcomeTransition;
  welcomeTransitionLoop?: boolean;
  backgroundStyle?: BackgroundStyle;
  customBackground?: string;
  buttons?: ManagedButton[];
  links: {
    discord: string;
    twitter: string;
    otherSubreddits: string[];
  };
  portals: {
    discord: PortalAsset;
    modmail: PortalAsset;
    x: PortalAsset;
    subreddits: Record<string, PortalAsset>;
    createPost: PortalAsset;
  };
};

export const APP_CONFIG: AppConfig = {
  introGifDesktop: '',
  introGifDesktopVariants: [],
  menuGifDesktop: '',
  introGifMobile: '',
  introGifMobileVariants: [],
  menuGifMobile: '',
  introGifFit: 'contain',
  links: {
    discord: '',
    twitter: '',
    otherSubreddits: [],
  },
  portals: {
    discord: {},
    modmail: {},
    x: {},
    subreddits: {},
    createPost: {},
  },
};
export const normalizeSubredditName = (subredditName?: string | null): string =>
  (subredditName ?? '').trim().replace(/^r\//i, '').toLowerCase();


/** A valid Reddit post fullname, used to reject arbitrary client-supplied IDs. */
const normalizeRedditPostId = (value: unknown): string | undefined =>
  typeof value === 'string' && /^t3_[a-z0-9]+$/i.test(value) ? value : undefined;

/** Only posts explicitly created as an admin panel are allowed to mutate config. */
export const isAdminPanelPostData = (value: unknown): boolean =>
  Boolean(
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).portalAdmin === true
  );

/**
 * Resolve the admin configuration for the current custom post.
 * Admin panels use their own post data; managed public posts follow their
 * server-written portalAdminPostId; legacy local posts fall back to this
 * installation's own Redis pointer. Redis itself is per-subreddit install.
 */
export const resolveRuntimeAdminPostId = (input: {
  currentPostId?: unknown;
  postData?: unknown;
  localAdminPostId?: unknown;
}): string | undefined => {
  if (isAdminPanelPostData(input.postData)) {
    return normalizeRedditPostId(input.currentPostId);
  }

  if (input.postData && typeof input.postData === 'object' && !Array.isArray(input.postData)) {
    const linkedId = normalizeRedditPostId((input.postData as Record<string, unknown>).portalAdminPostId);
    if (linkedId) return linkedId;
  }

  return normalizeRedditPostId(input.localAdminPostId);
};

/** Normalize and validate a requested managed subreddit name. */
export const normalizeManagedSubredditName = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const normalized = normalizeSubredditName(value);
  return /^[a-z0-9_]{2,21}$/.test(normalized) ? normalized : undefined;
};

export const getSubredditTitle = (subredditName?: string | null): string => {
  const normalized = normalizeSubredditName(subredditName);
  return normalized ? `r/${normalized}` : 'Community';
};

export const getSubredditLabel = (subredditName?: string | null): string => {
  const normalized = normalizeSubredditName(subredditName);
  if (!normalized) return 'Community';

  return normalized
    .split(/[_-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

export const getModmailLink = (subredditName?: string | null): string => {
  const normalized = normalizeSubredditName(subredditName);
  return normalized ? `https://www.reddit.com/message/compose?to=r/${normalized}` : '';
};

export const getSubredditLink = (subredditName?: string | null): string => {
  const normalized = normalizeSubredditName(subredditName);
  return normalized ? `https://www.reddit.com/r/${normalized}/` : '';
};

export const getSubredditAboutLink = (subredditName?: string | null): string => {
  const normalized = normalizeSubredditName(subredditName);
  return normalized ? `https://www.reddit.com/r/${normalized}/about/` : '';
};

/**
 * Accept only a direct subreddit landing-page URL on Reddit. Posts, profiles,
 * query parameters, fragments, and off-platform hosts are deliberately rejected.
 */
export const getSubredditNameFromUrl = (value?: string | null): string | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;

  try {
    const parsed = new URL(value.trim());
    const hostname = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== 'https:' ||
      !['reddit.com', 'www.reddit.com', 'old.reddit.com'].includes(hostname) ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      parsed.search ||
      parsed.hash
    ) {
      return undefined;
    }

    const match = parsed.pathname.match(/^\/r\/([A-Za-z0-9_]{2,21})\/?$/i);
    return match?.[1];
  } catch {
    return undefined;
  }
};

export const isValidSubredditUrl = (value?: string | null): boolean =>
  Boolean(getSubredditNameFromUrl(value));

/**
 * Media shown by the app must come from Reddit after a Devvit media.upload().
 * External hosts, data URLs, and blob URLs are rejected.
 */
export const isRedditHostedMediaUrl = (value?: string | null): boolean => {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'i.redd.it' ||
      host === 'preview.redd.it' ||
      host === 'external-preview.redd.it' ||
      host.endsWith('.redditmedia.com') ||
      host.endsWith('.redditstatic.com')
    );
  } catch {
    return false;
  }
};

export const sanitizeMediaUrl = (value?: string | null): string | undefined =>
  isRedditHostedMediaUrl(value) ? value!.trim() : undefined;

export const sanitizeAdminConfigMedia = (config: AdminConfig): AdminConfig => {
  const welcomeGifVariants = (config.welcomeGifVariants ?? (config.welcomeGif ? [config.welcomeGif] : []))
    .map((url) => sanitizeMediaUrl(url))
    .filter((url): url is string => Boolean(url));
  const welcomeGifFitByUrl = Object.fromEntries(
    Object.entries(config.welcomeGifFitByUrl ?? {}).filter(([url]) => isRedditHostedMediaUrl(url)),
  );
  return {
    ...config,
    welcomeGif: welcomeGifVariants[0],
    welcomeGifVariants,
    welcomeGifFitByUrl,
    welcomeTransition: sanitizeWelcomeTransition(config.welcomeTransition),
    welcomeTransitionLoop: config.welcomeTransitionLoop === true,
    customBackground: sanitizeMediaUrl(config.customBackground),
    backgroundStyle: sanitizeMediaUrl(config.customBackground) ? (config.backgroundStyle ?? 'custom') : 'petals',
    assets: (config.assets ?? []).filter((asset) => isRedditHostedMediaUrl(asset.url)),
    buttons: (config.buttons ?? []).map((button) => ({
      ...button,
      background: sanitizeMediaUrl(button.background),
      icon: sanitizeMediaUrl(button.icon),
    })),
  };
};

export type RealtimeNavMessage =
  | { type: 'presence'; count: number; names: string[] }
  | { type: 'activity'; name: string; label: string }
  | { type: 'config-updated'; updatedAt: number };


export const DEMO_DESTINATIONS = [
  { id: 'demo-askreddit', label: 'Ask Reddit', name: 'AskReddit', accent: '#ff8c42', backgroundGradient: 'linear-gradient(120deg, #3a1d0d, #7a3b16, #140b07)' },
  { id: 'demo-science', label: 'Science', name: 'science', accent: '#6ecbff', backgroundGradient: 'linear-gradient(120deg, #10243a, #164b63, #07121f)' },
  { id: 'demo-books', label: 'Books', name: 'books', accent: '#b18cff', backgroundGradient: 'linear-gradient(120deg, #1b1b2f, #3d2c63, #090a12)' },
  { id: 'demo-space', label: 'Space', name: 'space', accent: '#8ff0c8', backgroundGradient: 'linear-gradient(120deg, #102f2b, #1d5c50, #071513)' },
  { id: 'demo-til', label: 'Today I Learned', name: 'todayilearned', accent: '#ff8fcf', backgroundGradient: 'linear-gradient(120deg, #35162f, #6b315b, #120914)' },
] as const;

export const getDemoAdminConfig = (): AdminConfig => ({
  version: 1,
  welcomeGif: undefined,
  welcomeGifVariants: [],
  welcomeGifFitByUrl: {},
  welcomeTransition: 'default',
  welcomeTransitionLoop: false,
  backgroundStyle: 'petals',
  customBackground: undefined,
  managedSubreddits: [],
  assets: [],
  buttons: DEMO_DESTINATIONS.map((destination) => ({
    id: destination.id,
    label: destination.label,
    type: 'subreddit',
    url: getSubredditLink(destination.name),
    accent: destination.accent,
    backgroundGradient: destination.backgroundGradient,
    enabled: true,
  })),
});

export const getDefaultAdminConfig = (): AdminConfig => getDemoAdminConfig();

export const getMonogram = (label?: string | null): string => {
  const cleaned = (label ?? '').replace(/^r\//i, '').replace(/[^a-z0-9]+/gi, ' ').trim();
  if (!cleaned) return 'r/';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
};

export const isUnconfiguredAdminConfig = (config?: Pick<AdminConfig, 'buttons'> | null): boolean =>
  !config || !Array.isArray(config.buttons) || config.buttons.length === 0;
