import { expect, it } from 'vitest';
import { UserChannelConfig } from '@/src/server/database/mongo/models/UserChannelConfig';
import { VALID_CHANNEL_IDS } from '@/src/modules/feed-home/shared/feed/channelPreferences';

it.each(VALID_CHANNEL_IDS)('the database accepts the "%s" channel', (activeChannel) => {
  expect(new UserChannelConfig({ userId: 'u1', activeChannel }).validateSync()).toBeUndefined();
});
