# Things that happen to people without their yes

Written 2026-12-26 after the friend link bug. The whole site was read for the same kind of mistake: somebody gets into a friendship, group, room or somebody's data, or something is done to a person, without that person agreeing, being told, or being able to undo it.

- Found by reading the code on `feat/cohort-pages` (commit 061f0e74). Nothing was attacked or tried on the live site.
- Every item in part 1 was read a second time to make sure the check really is missing. Parts 2 and 3 were read once.
- Nothing here is fixed yet.
- Short paths: `social/`, `messaging/`, `studyroom/`, `cohort/`, `notes/`, `feed-home/` are in `src/modules/`; `api/` is `src/app/api/`; `github/` is `api/personal-workspace/github/`; `auth/` is `src/server/infrastructure/auth/`.

## The five causes behind most of it

1. **A link counts as a yes** from the person who owns it: friends (1), group links (4), rooms (7).
2. **Being removed is not remembered**, so people come straight back: 2, 4, 5, 25, 30.
3. **"Continue as guest" is one account shared by every visitor**, and many places treat it as a person: 3, 9, 10, 12, 47, 50.
4. **Blocking and "Only me" are checked in some places and not in others**: 8, 18, 45, 46, 56.
5. **Things are done to people silently**: 5, 6, 11, 20, 24, 31, 37.

---

## Part 1. Fix first

### Friends and groups

**1. Anybody with your friend link becomes your friend. You are never asked.**
- The link never ends, cannot be changed, and works for everybody it is forwarded to. The page even says "You're friends the moment they open it".
- The stranger then sees your streak, past days, green dot, "last here" and what you are doing right now; can write without a request; can nudge you and send presents with their own words; and can put you into group chats.
- Fix: opening the link sends a friend request that you accept or decline. Add "Make a new link", which ends the old one.
- Where: `social/server/follows.ts:213` (`befriendByLink`), `social/server/people.ts:45`, `social/client/people/PeoplePage.tsx:84`

**2. Somebody you removed can make themselves your friend again.**
- With the old link: one tap. Without it: if you took them off your followers but still follow them, their "Follow back" makes you friends at once.
- The same rule means that following somebody lets them become your friend without asking, even with "You say yes first" on.
- Fix: becoming friends always needs a yes from the other person. Removing somebody ends both sides.
- Where: `social/server/follows.ts:135`, `:174`

**3. The shared guest account has a friend link that works.**
- A guest taps "Invite a friend". Whoever opens that link becomes friends with every visitor who ever presses "Continue as guest". All of them see that person's friends-only things and can nudge them.
- Fix: no friend link for the guest, refuse the guest as the link's owner, refuse guests in `POST /api/social`, delete friendships the guest already has.
- Where: `social/shared/today/Today.tsx` (`Alone`), `social/server/follows.ts:213`, `api/social/route.ts:38`

**4. Somebody removed from a group chat walks back in with the same link.**
- The app says they "can't read or write any more". The link still works, and any member who may add people can also put them back.
- Fix: remember who was removed. Only an admin can bring them back.
- Where: `messaging/server/chat/groups.ts:132`, `:195-207`

**5. People are put into group chats without a question or a message.**
- A friend, or anybody you follow, adds you and you are in. Leave, and they can add you again, as often as they like. You can land in a group with somebody you blocked.
- Fix: everybody gets an invitation to accept, as strangers do now.
- Where: `messaging/server/chat/groups.ts:25-32`, `messaging/server/chat/members.ts:22`

### Study rooms

**6. A room can be handed to somebody who never agreed.**
- "Hand over & leave" makes the chosen person the owner at once, without a message. The server accepts anybody, even a person who was never in the room or who blocked the sender. The settings page promises "You stay the owner until they accept".
- Fix: use the ask-and-accept way that already exists. Nobody accepts: close the room.
- Where: `studyroom/server/studyroom/room-governance.service.ts:741`, `:976`

**7. "Only with the link" rooms have an address that can be guessed.**
- The address is the room's name. When the name is taken, four digits are added, so "library-1234" has 9,000 possibilities. It cannot be changed, even by renaming the room.
- Fix: the same random link, with a reset, that private rooms have.
- Where: `studyroom/server/studyroom/room-management.service.ts:176`, `studyroom.policy.ts:287`

**8. Blocking somebody does nothing in study rooms.**
- They still see your room, join it, see your name and photo, and write in the same chat. Only cohort events check blocks, and only against the host.
- Fix: check the owner's blocks for every room and every list of rooms.
- Where: `studyroom/server/studyroom/studyroom.policy.ts:315`, `room-discovery.service.ts:55`

### Notes and GitHub

**9. One guest connects GitHub and every guest gets that person's notes.**
- The connection is saved on the shared account. Every other guest can then read those notes, add their own to that GitHub, or disconnect it.
- Fix: refuse guests on every GitHub route, hide the button, delete the connection if the guest has one.
- Where: `github/vault.ts:90`, `:249`, `github/app/flow.ts:42`

**10. A hand-made cookie can open somebody else's notes on GitHub.**
- The cookie says which GitHub installation and which repository to use, and the server believes it. It then asks GitHub for a fresh key to that repository. Saving has no check that the repository belongs to the same person. The attacker must know the installation number and the repository name.
- Fix: read both only from the person's own row in the database. Refuse to save into a repository that belongs to another account.
- Where: `github/vault.ts:183-226`, `github/publish/route.ts:314`

**11. Undone picks the GitHub repository itself, even a public one, and calls it "Private".**
- It takes "undone-notes", otherwise any repository with "undone" in its name, otherwise the first one it finds, and starts uploading. In a public repository the notes are public. It can also be a company's repository that colleagues read.
- Fix: show the list and ask. Refuse public repositories. List only what this person can open themselves.
- Where: `github/app/config.ts:470-518`, `notes/client/personal-workspace/ui/connect-github-modal.tsx:234`

### Cohorts

**12. Guests can open and control each other's "private" cohorts.**
- A guest makes a cohort for "only you". It shows on every other guest's Home, with everything in it, and any guest can make its invite link.
- Fix: making a cohort needs an own account. Hide the ones the guest account owns.
- Where: `api/cohort-builder/intake/route.ts:25`, `feed-home/server/home/home.service.ts:139`, `api/cohort/[id]/invite-link/route.ts`

**13. A cohort's creator cannot remove anybody.**
- Somebody unwanted joins with a forwarded link and stays for good, with the lessons, the chat and the Hall of Fame. A person the creator blocked can join too.
- Fix: "Remove" for the creator and moderators, remembered when somebody joins. Refuse people the creator blocked.
- Where: `api/cohort/[id]/join/route.ts:150` (the only place a member is deleted), `cohort/server/cohort/cohortAccessPolicy.ts:35`

**14. Making a cohort public shows its old private chat to strangers.**
- Everybody who joins later reads the chat from the first message. The people who wrote there are not asked or told, and it cannot be undone.
- Fix: newcomers see the chat from the day they join, as in group chats. Say it before publishing, and tell the members.
- Where: `messaging/server/chat/access.ts:65`, `src/modules/cohort-builder/server/cohort-builder/delivery.adapter.ts:204`

### Accounts

**15. Anybody can register with your email, and you are locked out.**
- No email is ever sent to check it. You then get "already exists", GitHub sign-in is refused, and there is no password reset.
- Fix: confirm the email before the account counts, and add a password reset.
- Where: `api/auth/register/route.ts:51`

**16. Passwords can be guessed without any limit.**
- The public username is enough to try, and passwords can be six characters.
- Fix: a limit per account and per address, for signing in and registering.
- Where: `auth/auth.config.ts:45`, `api/auth/register/route.ts:27`

**17. People who sign up with GitHub or Slack are treated as the shared guest.**
- They have no username, so the site gives them "guest". They cannot follow, write or join, and cannot pick a username to get out of it. Needs one real GitHub sign-up to see it happen.
- Fix: leave the username empty, and recognise the guest by email only.
- Where: `auth/auth.config.ts:118`, `auth/guestAccount.ts:12`

---

## Part 2. Fix next

### Friends and groups

**18. "Only me" for your days does not count for friends.** They still see your streak, when you got in and "not here for 3 days". Fix: obey the setting on Today and in both kinds of photos. `social/server/today.ts:81-127`, `:183`

**19. There is no "Remove friend".** "Stop following" leaves them following you and seeing everything. The server can already do it; no screen offers it. `social/shared/people-ui/FollowButton.tsx:47`, `social/server/actions.ts:28`

**20. "You and X are friends now" disappears unread.** Opening Social marks all such messages as read, and no page lists them. `api/social/today/route.ts:13`

**21. Reports go nowhere.** "Thank you. We'll look at it", but no page or email shows them to you. `social/server/follows.ts:208`, `messaging/server/chat/actions.ts:177`

**22. A removed friend can keep writing without a request**, if there was one message before. `messaging/server/chat/messages.ts:51`, `access.ts:79`

**23. "Ask me first" on a group link is easy to get round**: any member can add people directly. `messaging/shared/chat.ts:38`, `groups.ts:119`

**24. Group invitations have no real limit, and "No, thanks" does not hold.** Thousands of strangers can be invited a day, and asked again right after a no. `messaging/server/chat/groups.ts:34-54`

**25. Invitations of a removed member keep working for 7 days**, and nobody can see or cancel them. `messaging/server/chat/requests.ts:86`

**26. The 60-friend limit counts only for whoever taps**, so a leaked friend link has no end. `social/server/follows.ts:96`

**27. A friend can flood you with promise notifications** by promising and taking it back. `social/server/actions.ts:155`

**28. Somebody banned from writing can still send presents with their own words.** `social/server/actions.ts:277`

**29. "Delete for everybody" leaves the words in the "pinned" line.** `messaging/server/chat/actions.ts:105`

### Study rooms

**30. Somebody removed from a private room returns with the same link** after two minutes. `studyroom/server/studyroom/room-governance.service.ts:208`

**31. You can be made a room's helper without being asked, and cannot give it up.** The list of helpers is always empty for the owner, because the page reads the wrong field. `room-governance.service.ts:91`, `studyroom/client/studyroom/components/RoomSettingsModal.tsx:160`

**32. The secret code of a private room is sent to everybody inside**, also after a reset. `studyroom/server/studyroom/studyroom.service.ts:1115`

**33. People who left a cohort keep their power over its rooms.** `studyroom.policy.ts:104`

**34. Opening a private room to everybody shows its old chat, without a warning.** Closing an open one throws people out. `room-management.service.ts:330`

**35. A goal you shared with friends is posted in the next public room by itself.** `studyroom/client/studyroom/hooks/useSessionGoal.ts:39`

**36. Ban and "Close room" act on one tap**, right below harmless choices. `studyroom/client/studyroom/room/components/ParticipantActionsMenu.tsx:140`

**37. Removing an event does not tell the people who said they would come.** `studyroom/server/studyroom/events.service.ts:124`

**38. An account that is not allowed to write can still make public rooms with any title.** `studyroom.policy.ts:200`

### Notes

**39. A shared note keeps sharing what you write later, and the page does not say so.** Leaving a cohort leaves your notes there, still updating. Fix: say it in the share window, show "Shared" on the open note, ask when leaving. `notes/client/sharing/noteSharing.ts:119`, `notes/server/sharing/sharing.ts:86`

**40. Sharing with a public cohort means everybody**, but looks the same as a private one. `notes/client/notes/components/ShareDialog/ShareDialog.tsx`

**41. Signing out leaves your GitHub link for the next person on that computer.** `github/vault.ts:183`

**42. Connecting another repository can delete notes from your device without asking.** `notes/client/personal-workspace/local/repository.ts:1166`

### Cohorts

**43. "Only you can see this" is shown while others are still inside.** `cohort/client/cohort/components/InviteButton.tsx:19`

**44. Publishing shows the text of uploaded PDFs to everybody without saying so**, and cannot be undone. `src/modules/cohort-builder/shared/cohort-builder/delivery.ts`

**45. The Hall of Fame shows learning time and streaks to people who do not follow you.** The setting says "Followers", the Hall treats it as "everyone", and Legends ignores it. `cohort/server/hall/hall.service.ts:93`, `:119`

**46. Photos of members are shown on Explore to anybody**, also signed out. `feed-home/server/explore/catalog.service.ts:43`

**47. Guests change each other's learning**: a piece one guest finishes disappears for all of them, and one can leave a cohort for all. `api/progress/chunk/route.ts:90`, `api/cohort/[id]/join/route.ts:121`

**48. Learning time can be faked**, and so can a place in the Hall of Fame. `api/progress/chunk/route.ts:28`

**49. YouTube and page import work for anybody, without signing in or a limit**, so a script can use up your quota. `api/import/**`

### Accounts

**50. Any guest can change the guest's name, picture and bio for everybody**, and anybody can set a picture from their own server, which then sees who looks at it. `api/user/profile/route.ts:50`

**51. Signing up turns your email into a public name.** jane.doe.1987@… becomes "jane_doe_1987". `api/auth/register/route.ts:37`

**52. Anybody can register as "support", "admin" or "undone".** The list of forbidden names is only used when renaming. `api/auth/register/route.ts:37`

**53. You cannot change your password, sign out everywhere or delete your account.** `auth/auth.config.ts:86`

**54. A name somebody gives up can be taken at once**, and old links to them open a stranger's page. `src/modules/auth-user/server/user/username.service.ts`

**55. The waitlist takes other people's email and phone number as agreed.** `api/waitlist/route.ts`

---

## Part 3. Small, or a choice for you

- **56. Blocking says "can't write to you"**, but in shared groups they still can and still notify you. `messaging/client/chat/dialogs/Sure.tsx:51`
- 57. Hiding your friends list still shows up to three friends you share. `social/server/profile.ts:46`
- 58. Everybody can be found by name; there is no switch to stay out of search. `social/server/profile.ts:227`
- 59. A declined person can ask again at once, for ever. `social/server/follows.ts:170`
- 60. A note's old link works again when you switch the link back on. `notes/server/sharing/sharing.ts:117`
- 61. A note taken down gives its owner no message. `notes/server/sharing/sharing.ts:221`
- 62. A note written signed out seems to vanish after signing in. `notes/client/notes/repositories/notes.repository.ts:145`
- 63. Group owner and admin rights are handed over without a question. `messaging/server/chat/groups.ts:144`
- 64. A scheduled message that cannot be sent is thrown away silently. `messaging/server/chat/messages.ts:127`
- 65. Group invitations and join requests do not light the dot in the menu. `social/server/load.ts:22`
- 66. An offer to own a room has no "No, thanks" button. `studyroom/client/studyroom/room/RoomScreen.tsx:275`
- 67. "Remove" shortens a ban to two minutes. `room-governance.service.ts:229`
- 68. A room's owner can read for ever who came and when. `room-governance.service.ts:868`
- 69. Cohort invite links never end and nobody is told who joined. An end date and "Ask me first" would help; group chats have both.
- 70. The old email invitations to cohorts still work on the server, but no page uses them. Remove them. `api/cohort/invitations/**`
- 71. Notifications stay on for the previous person after signing out, and there is no page to turn them off. `src/client/components/global/Sidebar/ProfilePill.tsx:53`
- 72. Bookmarks, home search text and timer numbers are seen by the next person on that computer.
- 73. If the sign-in secret were ever missing on the server, the site would use one written in the code. It should refuse to start. `auth/auth.config.ts:25`
- 74. "Disconnect GitHub" can say it worked when it did not. `github/disconnect/route.ts:10`
- 75. The suitcase on Explore still shows cohorts you left. `feed-home/server/explore/suitcase.service.ts:30`
- 76. `/api/dev/logs` is closed only by a setting. `api/dev/logs/route.ts:8`

## Not checked

- `/api/corsair` goes into an outside package, with no sign-in check of ours. No page uses it: best removed.
- `packages/interaction-builder` (the builder's assistant) was not in this copy of the project.
- What is set on the live server: secrets, firewall, and whether the guest account already has friends, a GitHub connection or cohorts.

## Checked and fine

- Friend, group and cohort codes are random and cannot be guessed. Opening a link never joins by itself.
- Chats, messages, files and search check who is in the chat. After leaving or being removed there is no reading.
- Message requests: one message, and no green dot, typing or read ticks before a yes.
- Shared notes: every read checks access, stopping works at once, and only the owner can change them.
- Private and unpublished cohorts do not leak into the feed, Explore, search or Google.
- Progress, notifications and settings always belong to whoever is signed in; ids from the browser are not trusted.
- Bans in rooms are checked on entering, staying, reading and writing.
- Nobody can give themselves a role. Sign-in links cannot send people to other sites. No page shows somebody's email to others.
