import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  isAdminPanelPostData,
  isRedditHostedMediaUrl,
  normalizeManagedSubredditName,
  resolveRuntimeAdminPostId,
  sanitizeAdminConfigMedia,
  sanitizeWelcomeTransition,
  resolveWelcomeEffect,
  getDemoAdminConfig,
  getMonogram,
  isUnconfiguredAdminConfig,
} from '../src/shared/subreddit.ts';

assert.equal(isAdminPanelPostData({ portalAdmin: true, portalConfig: 'compressed' }), true);
assert.equal(isAdminPanelPostData({ portalAdmin: false, portalConfig: 'compressed' }), false);
assert.equal(isAdminPanelPostData({ portalConfig: 'compressed' }), false);
assert.equal(isAdminPanelPostData(null), false);
assert.equal(isAdminPanelPostData('portalAdmin'), false);

assert.equal(
  resolveRuntimeAdminPostId({
    currentPostId: 't3_sourceadmin',
    postData: { portalAdmin: true, portalAdminPostId: 't3_otheradmin' },
    localAdminPostId: 't3_localadmin',
  }),
  't3_sourceadmin',
);
assert.equal(
  resolveRuntimeAdminPostId({
    currentPostId: 't3_targetpost',
    postData: { portalAdminPostId: 't3_sourceadmin' },
    localAdminPostId: 't3_targetadmin',
  }),
  't3_sourceadmin',
);
assert.equal(
  resolveRuntimeAdminPostId({ currentPostId: 't3_localpost', postData: {}, localAdminPostId: 't3_localadmin' }),
  't3_localadmin',
);

assert.equal(normalizeManagedSubredditName(' r/Example_Sub '), 'example_sub');
assert.equal(normalizeManagedSubredditName('TwoLetters'), 'twoletters');
for (const invalid of ['', 'r/', 'name/with/slash', 'https://reddit.com/r/foo/', 'a', 'x'.repeat(22), null, 42]) {
  assert.equal(normalizeManagedSubredditName(invalid), undefined, String(invalid));
}

assert.equal(isRedditHostedMediaUrl('https://i.redd.it/example.png'), true);
assert.equal(isRedditHostedMediaUrl('https://preview.redd.it/example.gif'), true);
assert.equal(isRedditHostedMediaUrl('https://styles.redditmedia.com/icon.png'), true);
assert.equal(isRedditHostedMediaUrl('https://www.redditstatic.com/icon.png'), true);
assert.equal(isRedditHostedMediaUrl('https://media.giphy.com/media/x/giphy.gif'), false);
assert.equal(isRedditHostedMediaUrl('https://i.imgur.com/example.png'), false);
assert.equal(isRedditHostedMediaUrl('data:image/png;base64,abc'), false);

const sanitized = sanitizeAdminConfigMedia({
  version: 1,
  welcomeGif: 'https://media.giphy.com/media/x/giphy.gif',
  welcomeGifVariants: ['https://i.redd.it/welcome.gif', 'https://i.imgur.com/nope.gif'],
  customBackground: 'https://example.com/bg.png',
  backgroundStyle: 'custom',
  managedSubreddits: [],
  assets: [
    { id: 'ok', name: 'ok', url: 'https://i.redd.it/ok.png', type: 'image' },
    { id: 'bad', name: 'bad', url: 'https://cdn.example/bad.png', type: 'image' },
  ],
  buttons: [{ id: 'b1', label: 'One', type: 'subreddit', url: 'https://www.reddit.com/r/example/', icon: 'https://i.imgur.com/x.png', background: 'https://i.redd.it/bg.png' }],
});
assert.deepEqual(sanitized.welcomeGifVariants, ['https://i.redd.it/welcome.gif']);
assert.equal(sanitized.customBackground, undefined);
assert.equal(sanitized.backgroundStyle, 'petals');
assert.equal(sanitized.assets.length, 1);
assert.equal(sanitized.buttons[0]?.icon, undefined);
assert.equal(sanitized.buttons[0]?.background, 'https://i.redd.it/bg.png');
assert.equal(sanitized.welcomeTransition, 'default');
assert.equal(sanitized.welcomeTransitionLoop, false);
assert.equal(sanitizeWelcomeTransition('fire'), 'fire');
assert.equal(sanitizeWelcomeTransition('glass'), 'default');
assert.equal(sanitizeWelcomeTransition('nope'), 'default');
assert.equal(resolveWelcomeEffect('water'), 'water');
assert.equal(resolveWelcomeEffect('random', () => 0), 'fire');
assert.equal(resolveWelcomeEffect('glass'), 'default');
assert.equal(getDemoAdminConfig().welcomeTransition, 'default');
assert.equal(getDemoAdminConfig().welcomeTransitionLoop, false);
const picker = await readFile(new URL('../src/client/TransitionPicker.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(picker, /glass|Glass|shatter/, 'picker must not offer the Glass transition');
assert.match(picker, /id: 'fire'/);
assert.match(picker, /id: 'water'/);
assert.match(picker, /id: 'petals'/);
assert.match(picker, /id: 'light'/);
const effectsSource = await readFile(new URL('../src/client/welcomeEffects.ts', import.meta.url), 'utf8');
assert.doesNotMatch(effectsSource, /glass|Glass|shatter/, 'welcome effects must not include the Glass transition');
assert.ok(
  !effectsSource.includes('smoothstep(1.08, 0.02') &&
  !effectsSource.includes('smoothstep(0.7, 0.0') &&
  !effectsSource.includes('smoothstep(0.48, 0.0') &&
  !effectsSource.includes('smoothstep(reach + 0.22, 0.0') &&
  !effectsSource.includes('smoothstep(0.04, -0.04'),
  'GLSL smoothstep edges must be ascending to avoid undefined results',
);
assert.ok(effectsSource.includes("const fallbackCanvas = document.createElement('canvas');"), 'failed WebGL initialization must use a fresh canvas for 2D fallback');
assert.ok(effectsSource.includes('fallbackCanvas.remove();'), 'the fallback canvas must be removed during cleanup');
assert.match(effectsSource, /blackbody/);
assert.match(effectsSource, /caustic/);
assert.match(effectsSource, /petalSdf/);
assert.match(effectsSource, /getContext\('webgl'/);
assert.match(effectsSource, /startCanvasFallback/);

const server = await readFile(new URL('../src/server/index.ts', import.meta.url), 'utf8');
const route = (path, method = 'post') => {
  const marker = `app.${method}('${path}'`;
  const start = server.indexOf(marker);
  assert.notEqual(start, -1, `missing route ${method.toUpperCase()} ${path}`);
  const nextRoute = server.indexOf('\napp.', start + 1);
  return server.slice(start, nextRoute < 0 ? server.length : nextRoute);
};
for (const path of [
  '/api/admin/config',
  '/api/admin/save',
  '/api/admin/upload-asset/chunk',
  '/api/admin/upload-asset/finalize',
  '/api/admin/upload-asset',
]) {
  const method = path === '/api/admin/config' ? 'get' : 'post';
  assert.match(route(path, method), /requireModeratorAccess\(\)/, `${path} must require a live moderator of the current subreddit`);
}
assert.match(route('/internal/menu/create-post'), /isCurrentUserModerator\(subredditName\)/, 'custom-post menu endpoint must authorize the caller server-side');
assert.match(route('/api/admin/access', 'get'), /requireAdminPanelOwner\(\)/, 'only the top moderator may scan the moderator roster');
assert.match(route('/api/admin/access'), /requireAdminPanelOwner\(\)/, 'only the top moderator may grant or revoke access');
assert.match(route('/api/moderator/create-post'), /isCurrentUserModerator\(subredditName\)/, 'moderator create-post API must check moderator status server-side');
assert.doesNotMatch(server, /app\.post\('\/api\/activity'/, 'navigation activity must not be broadcast');
assert.doesNotMatch(server, /resolveViewerUsername|context\.username.*presence|parsed\.name/, 'presence must not read or expose viewer usernames');
assert.match(route('/api/presence'), /JSON\.stringify\(\{ at: Date\.now\(\) \}\)/, 'presence records must contain timestamps only');
assert.match(route('/api/presence'), /return c\.json\(presence\)/, 'presence endpoint returns only the anonymous count');
const saveRoute = route('/api/admin/save');
assert.match(saveRoute, /managedSubreddits: \[\]/, 'saved config must clear cross-subreddit publishing targets');
assert.doesNotMatch(saveRoute, /submitCustomPost/, 'settings save must not create posts in other communities');
assert.match(saveRoute, /normalizeSubredditName\(currentPost\.subredditName\).*normalizeSubredditName\(context\.subredditName\)/, 'the only post update must verify it belongs to the current subreddit');
const clientMenu = await readFile(new URL('../src/client/MenuApp.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(clientMenu, /publishActivity|viewerUsername|Welcome, u\//, 'client must not publish activity or display server-resolved usernames');
assert.match(clientMenu, /const INLINE_PAGE_SIZE = 4/, 'inline view must cap each page at four destinations');
assert.match(clientMenu, /portals\.slice\(currentInlinePage \* INLINE_PAGE_SIZE, \(currentInlinePage \+ 1\) \* INLINE_PAGE_SIZE\)/, 'inline view must render only the current page');
assert.match(clientMenu, /Open full menu/, 'expanded mode must remain available for the full destination list');
assert.doesNotMatch(clientMenu, /lockHorizontalScroll|addEventListener\('focusin'/, 'layout must not rely on scroll-reset listeners');
const presenceClient = await readFile(new URL('../src/client/useLivePresence.ts', import.meta.url), 'utf8');
assert.doesNotMatch(presenceClient, /names|activity|message\.name|message\.label/, 'client presence UI must not process identities or navigation activity');
assert.doesNotMatch(server, /isSubredditSfw|filterSfwConfig|unsafeSubreddits/, 'community classification must not block navigation or managed-community configuration');
assert.match(server, /if \(subreddit\.nsfw\) return undefined/, 'community icons can be omitted independently of their navigation destinations');
assert.ok(server.includes('const moderators = await subreddit.getModerators().all()'), 'delegation must scan the full live moderator-team listing');
assert.match(server, /await isCurrentUserModerator\(subredditName\)/, 'moderator access must revalidate live moderator status');
assert.match(server, /media\.upload\(/, 'asset uploads must use the Devvit media plugin');
assert.doesNotMatch(server, /entry: 'admin'/, 'the app must not create a separate admin post type');
assert.match(server, /entry: 'default'/, 'posts must use the single default entrypoint');
assert.match(server, /ensureExamplePost/, 'install and menu flows must create or restore the example post');
assert.match(server, /seedDemoConfig/, 'example posts must be seeded with demo destinations');
assert.match(server, /settings\.communityIcon/, 'demo icons must come from Reddit community icons');
assert.match(server, /media\.upload\(\{ url: icon, type: 'image' \}\)/, 'community icons should be re-uploaded through Devvit media when possible');
assert.equal(getDemoAdminConfig().buttons.length, 5);
assert.equal(isUnconfiguredAdminConfig({ buttons: [] }), true);
assert.equal(getMonogram('Ask Reddit'), 'AR');
assert.equal(getMonogram('Science'), 'SC');

const config = await readFile(new URL('../devvit.json', import.meta.url), 'utf8');
assert.match(config, /"default"/);
assert.match(config, /"expanded"/);
assert.doesNotMatch(config, /"admin"/);
assert.match(config, /"realtime": true/);
assert.match(config, /onAppInstall/);
assert.doesNotMatch(config, /SUBMIT_POST|asUser/, 'the app must not request unused as-user post permissions');

const css = await readFile(new URL('../src/client/index.css', import.meta.url), 'utf8');
const inlineLayout = css.slice(css.indexOf('html:has(.app--inline)'));
assert.match(inlineLayout, /html:has\(\.app--inline\)[\s\S]*?height:\s*100%[\s\S]*?overflow:\s*hidden/, 'inline document must retain the fixed-height clipped viewport');
assert.match(inlineLayout, /\.app--inline\s*\{[\s\S]*?height:\s*100%[\s\S]*?overflow:\s*hidden/, 'inline app must not expand beyond its post viewport');
assert.match(inlineLayout, /\.app--inline \.menu__content\s*\{[\s\S]*?height:\s*100%[\s\S]*?overflow:\s*hidden/, 'inline content must be clipped within the fixed-height post');
assert.doesNotMatch(inlineLayout, /overflow(?:-y)?:\s*visible/, 'inline layout must not enable document scrolling');
assert.doesNotMatch(css, /touch-action:\s*none/, 'inline CSS must not block ordinary button interaction');
assert.doesNotMatch(css, /overscroll-behavior:\s*none/, 'inline CSS must not lock overscroll');

console.log('COMMUNITY_ISOLATION_TESTS_PASS');
