# Community Navigation for Reddit

Community Navigation is a Reddit Devvit custom post that helps members find related subreddits. Each community has one navigation post. Members see the destination menu, while moderators of that same subreddit can open its **Settings** panel.

## What the app provides

- A fixed-height inline feed card with up to four destinations visible per page.
- **Previous** and **Next** controls when more than four destinations are configured.
- **Open full menu** to view and scroll through the complete destination list in Expanded Mode.
- A moderator **Settings** button, shown only after the server confirms the viewer is a current moderator of that post's subreddit.
- Configurable subreddit buttons, welcome animations, backgrounds, and a reusable asset library.
- A built-in **Subreddit Menu** button that opens the current subreddit's `/about/` page.
- Anonymous live viewer count through Devvit realtime. No usernames or individual navigation activity are broadcast.
- An install/upgrade hook and a moderator menu action that create or restore the example post.

## How members use the post

1. Open the Community Navigation post in the feed or on the post page.
2. Use the visible destination buttons to open a subreddit.
3. If more destinations are available, use **Next** and **Previous** to move between inline pages.
4. Tap **Open full menu** to view and scroll through every configured destination in Expanded Mode.

The inline post remains fixed-height and does not create an internally scrolling document. The complete list is available in Expanded Mode.

## How moderators configure the post

1. Install the app in the subreddit.
2. The install hook creates a **Community Navigation** example post. If it is missing, a moderator can use the subreddit menu action **Create Community Navigation Post**.
3. Open that post as a moderator of the same subreddit. The **Settings** button appears in the top-right corner.
4. Settings opens in Expanded Mode. Add destinations and assets, then choose **Save & Apply**.
5. Ordinary members never see the Settings button. Every settings, save, and upload route rechecks live moderator status on the server.

Settings apply only to the navigation post in the current subreddit. The app does not create or update posts in other subreddits.

## Media rules

- Welcome animations, backgrounds, and icons are uploaded with Devvit `media.upload`.
- Saved media URLs must be Reddit-hosted (`i.redd.it`, `preview.redd.it`, `redditmedia.com`, or `redditstatic.com`).
- External image hosts, data URLs stored as display sources, and other upload paths are rejected.

## Destination rules

Configurable buttons must point to a direct Reddit subreddit URL such as `https://www.reddit.com/r/ExampleSubreddit/`. External sites, posts, profiles, query strings, and fragments are rejected.

Presence is anonymous and aggregate only. The server stores short-lived session timestamps, broadcasts a viewer count, and does not expose usernames or individual navigation activity.

## Review and resubmit

Reddit review needs one example post in the development community, at the version being reviewed.

These commands must be run on the developer's own machine after `npx devvit login`, because upload and publish use that Reddit login:

```bash
npm install
npx devvit login
npx devvit upload
```

`devvit upload` prints the new version. Then:

1. Open the development subreddit, usually `r/communitypro_dev`.
2. Confirm the uploaded version is installed.
3. If the example post is missing or still on an older version, use **Create Community Navigation Post** from the subreddit menu, or reinstall/upgrade the app so the install hook recreates it.
4. Open that post and confirm inline paging works, **Open full menu** displays the complete list, and a moderator account sees **Settings**.
5. Resubmit with `npx devvit publish`.

This cloud workspace cannot complete `devvit login` for the developer account.

## Compliance

The app uses Reddit-hosted media and direct subreddit destinations. Moderators are responsible for the destinations and media they configure, subject to Reddit's rules and the policies of their communities. Read the current [Devvit Rules](https://developers.reddit.com/docs/devvit_rules) before installing or submitting the app.
