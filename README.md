# Community Navigation for Reddit

Community Navigation is a reusable Reddit Devvit custom post that helps members find and move between related subreddits. The app ships with **Safe for Work demo destinations and media**. It can also be installed and configured by moderators in NSFW communities; subreddit NSFW status does not by itself block installation, navigation destinations, or managed-community configuration. The app now uses **one post type**. The same post shows the public menu, and moderators of the subreddit where that post lives see a **Settings** button in the top-right corner.

**The app package and its built-in demo content are SFW.** It does not bundle NSFW media or NSFW demo destinations. Community moderators remain responsible for the destinations and content they choose to configure in their own subreddit. All uploaded media goes through Reddit/Devvit media upload APIs.

## What the app provides

- One Community Navigation post per community.
- An inline feed card that expands vertically so the Reddit feed can scroll through all destinations, and **Open full menu** opens Expanded Mode.
- A moderator **Settings** button, shown only after the server confirms the viewer is a current moderator of that post’s subreddit.
- Configurable subreddit buttons, welcome GIFs, backgrounds, and a reusable asset library.
- A built-in **Subreddit Menu** button that opens the current subreddit’s `/about/` page.
- Anonymous live viewer count on the post through Devvit realtime. No usernames or individual navigation activity are broadcast.
- An install/upgrade hook and a moderator menu action that create or restore the example post.

## How members use the post

1. Open the Community Navigation post in the feed or on the post page.
2. Tap a destination button to open that subreddit.
3. Scroll the Reddit feed to view all destinations in the inline card.
4. Tap **Open full menu** for Expanded Mode.

The inline card expands naturally and does not intercept or lock Reddit's feed scrolling.

## How moderators configure the post

1. Install the app in the subreddit.
2. The install hook creates a **Community Navigation** example post with Safe for Work demo destinations. If it is missing, a moderator can use the subreddit menu action **Create Community Navigation Post**.
3. Open that post as a moderator of the same subreddit. The **Settings** button appears in the top-right corner.
4. Settings opens in Expanded Mode. Add welcome media, destinations, and assets appropriate for that community, then choose **Save & Apply**.
5. Ordinary members never see the Settings button. Every settings, save, and upload route rechecks live moderator status on the server.

Settings apply only to the navigation post in the current subreddit. The app does not create or update posts in other subreddits.

## Media rules

- Welcome GIFs, backgrounds, and icons are uploaded with Devvit `media.upload`.
- Saved media URLs must be Reddit-hosted (`i.redd.it`, `preview.redd.it`, `redditmedia.com`, or `redditstatic.com`).
- External image hosts, data URLs stored as display sources, and other upload paths are rejected.

## Destination rules

Configurable buttons must point to a direct Reddit subreddit URL such as `https://www.reddit.com/r/ExampleSubreddit/`. External sites, posts, profiles, query strings, and fragments are rejected.

Presence is anonymous and aggregate only. The server stores short-lived session timestamps, broadcasts a viewer count, and does not expose usernames or individual navigation activity.

## Review and resubmit

Reddit review needs one example post in the development community, at the version being reviewed.

These commands must be run on the developer’s own machine after `npx devvit login`, because upload and publish use that Reddit login:

```bash
npm install
npx devvit login
npx devvit upload
```

`devvit upload` prints the new version. Then:

1. Open the development subreddit, usually `r/communitypro_dev`.
2. Confirm the uploaded version is installed.
3. If the example post is missing or still on an older version, use **Create Community Navigation Post** from the subreddit menu, or reinstall/upgrade the app so the install hook recreates it.
4. Open that post and confirm the inline card expands with the feed, **Open full menu** works, and a moderator account sees **Settings**.
5. Resubmit with `npx devvit publish`.

This cloud workspace cannot complete `devvit login` for the developer account.

## Compliance

The app ships with SFW defaults and does not bundle NSFW media. Moderators are responsible for the destinations and media they configure, subject to Reddit's rules and the policies of their communities. Read the current [Devvit Rules](https://developers.reddit.com/docs/devvit_rules) before installing or submitting the app.