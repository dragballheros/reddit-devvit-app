import './index.css';

import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  APP_CONFIG,
  getSubredditAboutLink,
  getSubredditLink,
  getSubredditNameFromUrl,
  getDemoAdminConfig,
  getMonogram,
  getSubredditTitle,
  normalizeSubredditName,
  resolveWelcomeEffect,
  sanitizeWelcomeTransition,
  type WelcomeEffectName,
} from '../shared/subreddit';
import { AdminApp } from './admin';
import { readClientContext } from './safeContext';
import { publishActivity, useLivePresence } from './useLivePresence';
import { WelcomeEffectLayer } from './WelcomeEffectLayer';
import { prefersReducedMotion, WELCOME_BURST_MS } from './welcomeEffects';

const INTRO_DURATION_MS = 1900;

const readGap = (style: CSSStyleDeclaration) => {
  const gap = Number.parseFloat(style.rowGap || style.gap);
  return Number.isFinite(gap) ? gap : 0;
};

const cardsThatFit = (grid: HTMLElement) => {
  const style = getComputedStyle(grid);
  const padding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  const gap = readGap(style);
  const available = grid.clientHeight - padding;
  const cards = [...grid.querySelectorAll<HTMLElement>('.portal-button')];
  const measured = cards.reduce((tallest, card) => Math.max(tallest, card.getBoundingClientRect().height), 0);
  const fallback = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--portal-height')) || 72;
  const cardHeight = measured > 0 ? Math.max(measured, 44) : Math.max(fallback, 44);
  if (available <= 0) return 1;
  return Math.max(1, Math.floor((available + gap) / (cardHeight + gap)));
};

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Community navigation render error', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="boot-error">
          <div>
            <h1>Community Navigation</h1>
            <p>The navigation interface encountered a rendering error.</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

type PortalButtonProps = {
  label: string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  background?: string;
  backgroundGradient?: string;
  icon?: string;
  accent?: string;
  labelFont?: string;
  labelSize?: string;
  labelColor?: string;
  labelWeight?: number;
  index: number;
  disabled?: boolean;
  backgroundPositionX?: number;
  backgroundPositionY?: number;
  backgroundScale?: number;
};

const pickRandomItem = (items: string[], fallback: string) => {
  if (items.length === 0) return fallback;
  return items[Math.floor(Math.random() * items.length)] ?? fallback;
};

const PortalButton = ({
  label,
  onClick,
  background,
  backgroundGradient,
  icon,
  accent = '#ffffff',
  labelFont,
  labelSize,
  labelColor,
  labelWeight,
  index,
  disabled = false,
  backgroundPositionX = 50,
  backgroundPositionY = 50,
  backgroundScale = 1,
}: PortalButtonProps) => {
  return (
    <button
      className={`portal-button${background ? ' portal-button--image' : ''}`}
      style={
        {
          '--portal-accent': accent,
          '--portal-index': index,
          '--portal-gradient': backgroundGradient ?? 'linear-gradient(120deg, #111827, #000000)',
          '--portal-label-font': labelFont ?? 'Inter, ui-sans-serif, system-ui, sans-serif',
          '--portal-label-size': labelSize ?? 'clamp(0.9rem, 2.1vw, 1.35rem)',
          '--portal-label-color': labelColor ?? 'rgba(255,255,255,0.97)',
          '--portal-label-weight': labelWeight ?? 800,
        } as React.CSSProperties
      }
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-busy={disabled}
    >
      <span
        className={`portal-button__background${background ? '' : ' portal-button__background--empty'}`}
        style={{ backgroundImage: background ? `url("${background}")` : backgroundGradient, backgroundPosition: `${backgroundPositionX}% ${backgroundPositionY}%`, backgroundSize: background ? `${backgroundScale * 100}% auto` : undefined }}
        aria-hidden="true"
      />
      <span className="portal-button__glass" aria-hidden="true" />
      <span className="portal-button__sheen" aria-hidden="true" />
      <span className="portal-button__rim" aria-hidden="true" />
      <span className="portal-button__vignette" aria-hidden="true" />
      <span className="portal-button__foreground">
        <span className="portal-button__icon-shell" aria-hidden="true">
          {icon ? (
            <img
              className="portal-button__icon"
              src={icon}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
                const fallback = event.currentTarget.nextElementSibling;
                if (fallback instanceof HTMLElement) fallback.hidden = false;
              }}
            />
          ) : null}
          <span className="portal-button__icon-monogram" hidden={Boolean(icon)}>{label === 'Subreddit Menu' ? '☰' : getMonogram(label)}</span>
        </span>
        <span className="portal-button__content">
          <span className="portal-button__label">{label}</span>
        </span>
      </span>
    </button>
  );
};

type MenuAppProps = {
  mode: 'inline' | 'expanded';
};

export const MenuApp = ({ mode }: MenuAppProps) => {
  const client = readClientContext();
  const [introStage, setIntroStage] = useState<'hold' | 'burst' | 'done'>('hold');
  const [playedEffect, setPlayedEffect] = useState<WelcomeEffectName | 'default'>('default');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [config, setConfig] = useState(APP_CONFIG);
  const [viewerUsername, setViewerUsername] = useState<string | null>(null);
  const [runtimeSubredditName, setRuntimeSubredditName] = useState<string | null>(null);
  const [communityIcon, setCommunityIcon] = useState<string | null>(null);
  const [communityIconFailed, setCommunityIconFailed] = useState(false);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  const [channel, setChannel] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const pageSizeRef = useRef(1);
  const pageRef = useRef(0);
  pageRef.current = page;
  const isAndroid = client.clientName === 'ANDROID';
  const isInline = mode === 'inline';

  const loadConfig = useCallback(() => {
    fetch('/api/runtime-config')
      .then((response) => response.json())
      .then((payload: { config?: typeof APP_CONFIG; isModerator?: boolean; channel?: string | null; username?: string | null; subredditName?: string | null; communityIcon?: string | null }) => {
        if (payload.config) setConfig(payload.config);
        setIsModerator(Boolean(payload.isModerator));
        setChannel(payload.channel ?? null);
        setViewerUsername(payload.username?.trim() || null);
        setRuntimeSubredditName(payload.subredditName?.trim() || null);
        setCommunityIcon(payload.communityIcon?.trim() || null);
        setCommunityIconFailed(false);
        setConfigLoaded(true);
      })
      .catch((error) => {
        console.warn('Using bundled community navigation configuration:', error);
        setConfig({ ...APP_CONFIG, buttons: getDemoAdminConfig().buttons });
        setConfigLoaded(true);
      });
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    const lockHorizontalScroll = () => {
      if (window.scrollX !== 0 || document.documentElement.scrollLeft !== 0 || document.body.scrollLeft !== 0) {
        window.scrollTo(0, window.scrollY);
        document.documentElement.scrollLeft = 0;
        document.body.scrollLeft = 0;
      }
    };
    lockHorizontalScroll();
    window.addEventListener('scroll', lockHorizontalScroll, { passive: true });
    window.addEventListener('focusin', lockHorizontalScroll);
    window.addEventListener('resize', lockHorizontalScroll);
    return () => {
      window.removeEventListener('scroll', lockHorizontalScroll);
      window.removeEventListener('focusin', lockHorizontalScroll);
      window.removeEventListener('resize', lockHorizontalScroll);
    };
  }, []);

  const presence = useLivePresence(channel, loadConfig);

  const configuredWelcomeGifs = useMemo(
    () =>
      (config.welcomeGifVariants ?? (config.welcomeGif ? [config.welcomeGif] : []))
        .filter((url): url is string => typeof url === 'string' && url.trim().length > 0),
    [config],
  );
  const hasWelcomeGif = configuredWelcomeGifs.length > 0;
  const sessionGifSrc = useMemo(
    () => pickRandomItem(configuredWelcomeGifs, ''),
    [configuredWelcomeGifs],
  );
  const sessionGifFit = config.welcomeGifFitByUrl?.[sessionGifSrc] ?? 'natural';

  const activeSubredditName = runtimeSubredditName || client.subredditName;
  const subredditTitle = getSubredditTitle(activeSubredditName);
  const subredditLabel = activeSubredditName ? getSubredditTitle(activeSubredditName) : 'Community';
  const currentSubredditName = normalizeSubredditName(activeSubredditName);
  const greeting = viewerUsername ? `Welcome, u/${viewerUsername}` : 'Welcome traveler';
  const introMonogram = getMonogram(currentSubredditName || subredditTitle);
  const showIntroIcon = Boolean(communityIcon) && !communityIconFailed;

  useEffect(() => {
    setReducedMotion(prefersReducedMotion());
  }, []);

  useEffect(() => {
    if (!configLoaded) return;
    if (!hasWelcomeGif) {
      setIntroStage('done');
      return;
    }

    const effect = reducedMotion ? 'default' : resolveWelcomeEffect(sanitizeWelcomeTransition(config.welcomeTransition));
    setPlayedEffect(effect);
    setIntroStage('hold');
    const timer = window.setTimeout(() => {
      setIntroStage(effect === 'default' ? 'done' : 'burst');
    }, INTRO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [configLoaded, hasWelcomeGif, config.welcomeTransition, reducedMotion]);

  useEffect(() => {
    if (introStage !== 'burst') return;
    const timer = window.setTimeout(() => setIntroStage('done'), WELCOME_BURST_MS + 80);
    return () => window.clearTimeout(timer);
  }, [introStage]);

  const isIntroHidden = introStage === 'done';
  const showAmbient = introStage === 'done' && playedEffect !== 'default' && config.welcomeTransitionLoop === true && !reducedMotion;

  const portals = useMemo(() => {
    if (!configLoaded) return [];

    const subredditMenuButton = {
      label: 'Subreddit Menu',
      accent: '#6ecbff',
      backgroundGradient: 'linear-gradient(120deg, #10243a, #164b63, #07121f)',
      onClick: () => {
        const destination = getSubredditAboutLink(client.subredditName);
        publishActivity('subreddit-menu');
        if (destination) navigateTo(destination);
      },
    };

    const configuredButtons = (config.buttons ?? [])
      .filter((button) =>
        button.enabled !== false &&
        button.type === 'subreddit' &&
        Boolean(getSubredditNameFromUrl(button.url))
      )
      .map((button) => ({
        id: button.id,
        label: button.label,
        background: button.background,
        backgroundGradient: button.backgroundGradient,
        icon: button.icon,
        accent: button.accent,
        labelFont: button.labelFont,
        labelSize: button.labelSize,
        labelColor: button.labelColor,
        labelWeight: button.labelWeight,
        backgroundPositionX: button.backgroundPositionX,
        backgroundPositionY: button.backgroundPositionY,
        backgroundScale: button.backgroundScale,
        onClick: () => {
          const subredditName = getSubredditNameFromUrl(button.url);
          const destination = getSubredditLink(subredditName);
          publishActivity(button.id);
          if (destination) navigateTo(destination);
        },
      }));

    if (configuredButtons.length > 0) return [subredditMenuButton, ...configuredButtons];
    return [subredditMenuButton];
  }, [client.subredditName, config.buttons, configLoaded]);

  const pageCount = Math.max(1, Math.ceil(portals.length / pageSize));
  const visiblePortals = isInline
    ? portals.slice(page * pageSize, page * pageSize + pageSize)
    : portals;

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const measure = () => {
      const nextSize = cardsThatFit(grid);
      if (nextSize === pageSizeRef.current) return;
      const firstVisible = pageRef.current * pageSizeRef.current;
      pageSizeRef.current = nextSize;
      setPageSize(nextSize);
      const nextPageCount = Math.max(1, Math.ceil(Math.max(portals.length, 1) / nextSize));
      const nextPage = Math.min(Math.floor(firstVisible / nextSize), nextPageCount - 1);
      setPage(nextPage);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    const header = grid.previousElementSibling;
    const controls = grid.nextElementSibling;
    if (header instanceof HTMLElement) observer.observe(header);
    if (controls instanceof HTMLElement) observer.observe(controls);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [configLoaded, introStage, isInline, portals.length, pageSize, page]);

  useEffect(() => {
    if (page > pageCount - 1) setPage(Math.max(0, pageCount - 1));
  }, [page, pageCount]);

  const openExpanded = (event: React.MouseEvent<HTMLButtonElement>, screen: 'menu' | 'settings') => {
    try {
      requestExpandedMode(event.nativeEvent, 'expanded');
      if (screen === 'settings') sessionStorage.setItem('communitypro-open-settings', '1');
    } catch {
      window.location.href = screen === 'settings' ? './expanded.html?settings=1' : './expanded.html';
    }
  };

  useEffect(() => {
    if (!isInline && (sessionStorage.getItem('communitypro-open-settings') === '1' || new URLSearchParams(window.location.search).get('settings') === '1')) {
      sessionStorage.removeItem('communitypro-open-settings');
      setSettingsOpen(true);
    }
  }, [isInline]);

  if (settingsOpen && !isInline) {
    if (!isModerator) {
      return (
        <div className="boot-error">
          <div>
            <h1>Settings unavailable</h1>
            <p>Only moderators of {currentSubredditName ? `r/${currentSubredditName}` : 'this community'} can open settings.</p>
            <button className="ghost-button" onClick={() => setSettingsOpen(false)}>Back to menu</button>
          </div>
        </div>
      );
    }
    return <AdminApp onClose={() => { setSettingsOpen(false); loadConfig(); }} />;
  }

  return (
    <AppErrorBoundary>
      <div className={`app ${isInline ? 'app--inline' : 'app--expanded'} ${introStage === 'done' ? 'app--ready' : introStage === 'burst' ? 'app--revealing' : 'app--intro'} ${configLoaded ? '' : 'app--config-loading'} ${isAndroid ? 'app--android' : ''}`}>
      <section className={`menu menu--${config.backgroundStyle ?? 'petals'}`}>
        <div className="menu__overlay" />
        <div className="menu__content">
          <div className={`menu__background-layer menu__background-layer--${config.backgroundStyle ?? 'petals'}`} aria-hidden="true">
            {(config.backgroundStyle ?? 'petals') === 'petals' ? (
              <div className="menu__petals">
                {Array.from({ length: isInline ? 8 : 16 }, (_, index) => (
                  <span key={index} className={`menu__petal menu__petal--${index + 1}`} />
                ))}
              </div>
            ) : config.customBackground ? (
              <img className="menu__custom-background" src={config.customBackground} alt="" aria-hidden="true" />
            ) : (
              <div className="menu__petals">
                {Array.from({ length: isInline ? 8 : 16 }, (_, index) => (
                  <span key={index} className={`menu__petal menu__petal--${index + 1}`} />
                ))}
              </div>
            )}
          </div>
          {showAmbient && (
            <WelcomeEffectLayer effect={playedEffect} mode="ambient" className="menu-effect" />
          )}
          <header className="menu__header">
            <div className="menu__header-copy">
              <p className="menu__eyebrow">{subredditLabel}</p>
              <h1 className="menu__title" title={greeting}>{greeting}</h1>
              <p className="menu__presence" aria-live="polite">
                <span className={`menu__live-dot${presence.live ? ' menu__live-dot--on' : ''}`} />
                {presence.count > 0 ? `${presence.count} here now` : 'Tap a community to visit it'}
                {presence.activity ? ` · ${presence.activity}` : ''}
              </p>
            </div>
            {isModerator && (
              <button
                className="mod-button"
                type="button"
                aria-label="Open moderator settings"
                onClick={(event) => {
                  if (isInline) openExpanded(event, 'settings');
                  else setSettingsOpen(true);
                }}
              >
                Settings
              </button>
            )}
          </header>

          <div className="portal-grid" aria-label="Community navigation" ref={gridRef} data-page-size={pageSize}>
            {visiblePortals.map((portal, index) => (
              <PortalButton key={`${portal.label}-${index}`} {...portal} index={index} />
            ))}
            {configLoaded && (config.buttons ?? []).filter((button) => button.enabled !== false).length === 0 && (
              <p className="menu__empty">
                {isModerator
                  ? 'No destinations yet. Open Settings to add Safe for Work subreddit buttons.'
                  : 'More communities will appear here once moderators add them.'}
              </p>
            )}
          </div>

          <div className="menu__controls">
            {isInline && pageCount > 1 && (
              <>
                <button className="ghost-button" type="button" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</button>
                <span className="menu__page">{page + 1} / {pageCount}</span>
                <button className="ghost-button" type="button" disabled={page >= pageCount - 1} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Next</button>
              </>
            )}
            {isInline && (
              <button className="expand-button" type="button" onClick={(event) => openExpanded(event, 'menu')}>
                Open full menu
              </button>
            )}
          </div>
        </div>
      </section>

      {hasWelcomeGif && (
        <section className={`intro ${introStage === 'burst' ? 'intro--revealing' : ''} ${introStage === 'burst' && (playedEffect === 'water' || playedEffect === 'fire') ? 'intro--refract' : ''} ${isIntroHidden ? 'intro--hidden' : ''}`}>
          <img
            className="intro__media intro__media--wide"
            src={sessionGifSrc}
            alt="Welcome animation"
            crossOrigin="anonymous"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
            onError={() => setIntroStage('done')}
            style={{
              objectFit: config.introGifFit,
              ...(sessionGifFit === 'canvas'
                ? {
                    width: '100%',
                    height: '100%',
                    maxWidth: 'none',
                    maxHeight: 'none',
                  }
                : {}),
            }}
          />
          <div className="intro__identity">
            <div className="intro__icon-shell" aria-hidden="true">
              {showIntroIcon ? (
                <img
                  className="intro__icon"
                  src={communityIcon ?? ''}
                  alt=""
                  crossOrigin="anonymous"
                  loading="eager"
                  decoding="sync"
                  onError={() => setCommunityIconFailed(true)}
                />
              ) : (
                <span className="intro__icon-monogram">{introMonogram}</span>
              )}
            </div>
            <div className="intro__title" aria-label={subredditTitle}>
              {Array.from(subredditTitle).map((char, index) => (
                <span
                  key={`${char}-${index}`}
                  className="intro__title-letter"
                  style={{ animationDelay: `${index * 0.06}s` }}
                >
                  {char === ' ' ? '\u00A0' : char}
                </span>
              ))}
            </div>
          </div>
          {introStage === 'burst' && playedEffect !== 'default' && (
            <WelcomeEffectLayer effect={playedEffect} mode="burst" className="intro__effect" onDone={() => setIntroStage('done')} />
          )}
        </section>
      )}
      </div>
    </AppErrorBoundary>
  );
};
