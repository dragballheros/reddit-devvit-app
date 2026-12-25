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
const activityRoute = route('/api/activity');
assert.match(activityRoute, /buttonId\?: string/, 'activity endpoint must accept a configured button ID');
assert.match(activityRoute, /config\.buttons\.find/, 'activity labels must be resolved from saved moderator configuration');
assert.doesNotMatch(activityRoute, /payload\.label/, 'activity endpoint must not accept arbitrary client text');
assert.match(activityRoute, /SUBREDDIT_MENU_ACTIVITY_ID/, 'the fixed Subreddit Menu action must use a server-owned label');
const clientMenu = await readFile(new URL('../src/client/MenuApp.tsx', import.meta.url), 'utf8');
assert.match(clientMenu, /publishActivity\(button\.id\)/, 'configured activity events must send button IDs, not labels');
assert.match(clientMenu, /publishActivity\('subreddit-menu'\)/, 'the built-in menu action must send its fixed ID');
const presenceClient = await readFile(new URL('../src/client/useLivePresence.ts', import.meta.url), 'utf8');
assert.match(presenceClient, /JSON\.stringify\(\{ buttonId \}\)/, 'activity client payload must contain only the button ID');
assert.match(server, /subreddit\.nsfw !== true/, 'subreddit destinations must be verified as SFW');
assert.match(route('/api/admin/save'), /unsafeSubreddits/, 'saving must reject NSFW or unverifiable destinations');
assert.match(server, /return filterSfwConfig\(config\)/, 'runtime config must filter existing NSFW destinations');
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
assert.doesNotMatch(css, /overflow-y:\s*auto/, 'inline CSS must not create a vertical scroll panel');
assert.doesNotMatch(css, /touch-action:\s*none/, 'inline CSS must not block feed scrolling');
assert.doesNotMatch(css, /overscroll-behavior:\s*none/, 'inline CSS must not lock overscroll');

console.log('COMMUNITY_ISOLATION_TESTS_PASS');
