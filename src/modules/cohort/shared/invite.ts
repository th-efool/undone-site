export interface Audience {
  visibility: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY';
  /** The end of the invite link, while it is open. */
  code: string | null;
  /** When that link stops working. Null: never, as with links from before they ended. */
  until: string | null;
  learners: number;
  /** Made or moderates it, so may open and close the link. */
  runs: boolean;
}
export interface FriendAround { id: string; name: string; image: string | null; member: boolean }
/** What joining answers with. */
export interface Joined { chatEnabled: boolean; others: number; friends: FriendAround[] }
export interface InvitePreview {
  id: string;
  /** Published since the link was made: its own page is open to everybody. */
  isPublic: boolean;
  title: string;
  subtitle: string | null;
  description: string | null;
  cover: string | null;
  outcomes: string[];
  learners: number;
  minutes: number;
  creator: { name: string; image: string | null };
  seasons: { title: string; lessons: { id: string; title: string }[] }[];
}
export const invitePath = (code: string) => `/invite/${code}`;
