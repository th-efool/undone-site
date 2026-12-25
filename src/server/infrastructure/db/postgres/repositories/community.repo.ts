import { prisma } from '../client';

export const communityRepo = {
  getChannelMessages: async (channelId: string, limit = 50, beforeCursor?: string) => {
    const take = Math.min(100, Math.max(1, limit));
    return prisma.message.findMany({
      where: { channelId },
      take,
      ...(beforeCursor ? { skip: 1, cursor: { id: beforeCursor } } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        author: {
          select: { id: true, name: true, image: true, username: true },
        },
        reactions: {
          select: { emoji: true, userId: true },
        },
      },
    });
  },

};
