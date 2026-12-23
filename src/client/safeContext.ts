import { context } from '@devvit/web/client';

export type SafeClientContext = {
  username?: string;
  subredditName?: string;
  postId?: string;
  clientName?: string;
};

export const readClientContext = (): SafeClientContext => {
  try {
    return {
      username: context.username,
      subredditName: context.subredditName,
      postId: context.postId,
      clientName: context.client?.name,
    };
  } catch {
    return {};
  }
};
