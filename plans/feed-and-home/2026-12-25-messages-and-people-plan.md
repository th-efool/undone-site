# Messages and people

Status: in build, 2026-12-25. Asked for: "modify the PC website for /message … modern & good & proper like the rest of our pages … all menus, all popups … follow, following, friends, public and private parts of a profile, badges, the entire flow from searching a person … create groups smoothly … most of the features of Telegram".

Contracts: `src/modules/messaging/shared/chat.ts`, `src/modules/social/shared/people.ts`. Tables: `prisma/sql/social/social-follows-and-badges.sql`, `prisma/sql/messaging/messaging-chat.sql`.

## 1. What it is

**Every chat is a place.** The conversation sits on a painted landscape (canal, beach, mountains, night town, meadow) that you and your friend can change. Everything around it is the calm cream page of `/home` and `/body-doubling`. A new friend does not get an empty screen: the two of you stand in a field, and somebody has to speak first.

**A profile is a person, not a scoreboard.** You see somebody standing in their place with their goose, what they like talking about, the badges they are proud of, and the four weeks behind them in colour and pencil. Never which cohort or lesson anybody is on.

### Rules we hold on to
- Light page like `/home`: paper `#fbf7f0`, ink `#08143d`, royal `#1f2a8f`, yellow `#ffd475`, butter `#ffe7b0`, muted `#5a6079`, soft `#eef0f8`. Playfair Display for titles, Manrope for everything else. White rounded cards (26px), round buttons, no borders as decoration, no gradients, no glass.
- Plain words, short lines. "Delete this message?" "Keep it" / "Delete".
- We never announce an unfollow, a removed follower, a declined request or a block.
- Gems, lessons, courses, cohort progress: never here.
- Nothing asks for a click it could do without: sending, reacting and reading are instant, and mistakes can be undone.

## 2. People

### 2.1 Following and friends
| Button | Means | Tapping it |
|---|---|---|
| Follow | no tie | follows, or asks when they say yes first |
| Requested | I asked | takes it back |
| Follow back | they follow me | makes us friends |
| Following | I follow them | menu: stop following |
| Friends + Message | we follow each other | menu: stop following, take them off my followers |
| Unblock | I blocked them | lifts it |

- `Follow` is the truth. `Friendship` rows are the pairs that follow each other; `server/follows.ts` keeps both in step in one transaction, so body doubling keeps working.
- Asking to follow somebody is also a yes to them following back: "Be friends" makes both follow each other. "Just let them follow" accepts only.
- A friend link (`/friend/<code>`) still makes friends at once, and remembers who invited whom.
- Blocking removes both follows and the friendship. To the blocked person the profile does not exist and messages say "You can't write to them any more".
- The shared guest account can look at public parts, not follow or write.

### 2.2 Who sees what
One switch, "Anyone can follow me" (off by default: "I say yes first"), and six parts that can each be for everyone, followers, friends or only me. Defaults in `DEFAULT_PRIVACY`. A stranger always sees: photo, name, username, one line about them, the three numbers, and people you both know. "See it as…" shows the owner their page through a stranger's, a follower's or a friend's eyes. The server leaves hidden parts out of the answer; the page never receives them.

### 2.3 The profile, `/u/<username>`
1. The postcard: their figure on their place with their company; beside it name, @username, their line, followers / following / friends (open lists), buttons, "Lena, Kai and 4 more know you both".
2. Badges: pinned three first, then newest; what is missing is a pencil sketch. "All 14" opens the collection.
3. The last four weeks: 28 small portraits, in colour for days they were in, pencil for days they were not; the streak beside it.
4. "Ask me about": three typed things. Tapping one opens a chat with it written.
5. "You and Maya": days in the same photo, evenings side by side, promises kept. Zeroes are left out.
6. Photos together.
- Your own page edits in place: photo (crop, zoom, remove), name, username with a live check, line, ask-me, pinned badges, outfit (goes to body doubling), who sees what, link and QR.
- Finishing it: a small strip on your own page with only what is missing (photo, username, a line, one thing to ask). Gone when done, or when closed.

### 2.4 Finding people, `/people`
Search by name or username from the first letter; username matches first, then friends, people you both know, then the rest. A name match needs a start-of-word match. Suggestions: at most five, always with a reason. People who asked to follow you sit on top. "Not here yet?" copies your link or shows the QR.
Reach it from: the sidebar photo menu ("Your profile", "Find people"), Messages, body doubling's "Add a friend", every hover card.

### 2.5 Hover card
Resting on a name or face anywhere shows the person: place, figure, name, people in common, the right button, and for friends a line to write to them right there.

### 2.6 Badges
Kept in `Badge`. Worked out from things that already happened (`server/badges.ts`), checked after a finished day, a promise, a friendship and when the owner opens their page. Tiers raise the same badge. Every one has a picture in `public/images/people/badges/<key>.webp`; not-yet is that picture in pencil. Four are surprises: shown as a closed door until somebody gets them.
Earned badges arrive as one small toast, once, never two at a time.

| Key | Name | For | Tiers |
|---|---|---|---|
| on-a-roll | On a Roll | days in a row | 7, 30, 100, 365 |
| still-here | Still Here | days in all | 10, 50, 200, 500 |
| not-even-sunday | Not Even Sunday | full weeks, Monday to Sunday | 1, 5, 20 |
| overdid-it | Overdid It | three times the goal in a day | 1, 5, 25 |
| where-were-we | Where Were We? | came back after a week away (surprise) | – |
| look-who-it-is | Look Who It Is | won back a lost streak | 1, 3 |
| before-the-kettle | Before the Kettle | done before 7 in the morning | 1, 7, 30 |
| should-be-asleep | Should Be Asleep | done between midnight and 4 (surprise) | – |
| by-a-whisker | By a Whisker | done in the last ten minutes of a day (surprise) | – |
| plus-one | Plus One | somebody came through your link | 1, 3, 10 |
| same-frame | Same Frame | days in a photo with the same friend | 7, 30, 100 |
| everybody-look-up | Everybody Look Up | a photo of three or more with everybody in it | 1, 7, 30 |
| pull-up-a-chair | Pull Up a Chair | evenings side by side | 1, 10, 50 |
| left-you-something | Left You Something | things left for friends | 1, 10, 50 |
| worth-a-nudge | Worth a Nudge | friends who came after your nudge | 1, 10, 50 |
| took-the-hint | Took the Hint | came after a nudge yourself | 1, 10, 50 |
| the-dog-ate-it | The Dog Ate It | ten excuses (surprise) | – |
| good-as-my-word | Good as My Word | promises kept | 1, 5, 20 |
| same-again | Same Again? | promises kept with the same friend | 2, 5 |
| got-everyone-here | Got Everyone Here | friends | 5, 15, 40 |
| full-boat | Full Boat | a group you made, with people in it | 5, 20, 50 |
| pen-pals | Pen Pals | days on which you both wrote to the same friend | 7, 30, 100 |

`surprise.webp` is the closed door.

## 3. Messages

### 3.1 The page
Three panes: list (348), the place with the conversation, the panel (304, opened by the button in the header, remembered). Under 1180 wide the panel slides over; under 860 one pane at a time. One set of components for desktop and phone.

- **List**: title and "write" button, search, All / Unread / Friends / Groups, "2 people want to talk to you" when somebody asks, pinned chats, chats and new friends by time. Rows: photo with green dot, name, last words (draft first, then "is typing"), time, ticks for my own, pin, mute, @, count. Archived chats behind one row at the end.
- **Conversation**: day labels that stay on top while scrolling, runs of bubbles (same person, same day, within two minutes), unread line, jump-down button with count, reply quotes that jump and flash, reactions, ticks (sent, read), edited, service lines ("Lena let Tom in"), pinned bar (cycles through pins).
- **Writing**: grows to eight lines; Enter sends, Shift+Enter breaks (switchable); reply / edit strip; ↑ edits the last one; attach menu (photo or video, file, poll); paste and drop; emoji; hold to record or tap to lock voice; long-press or right-click send: without a sound, send later. Drafts stay per chat, also across devices.
- **Formatting**: `**bold**`, `_italic_`, `~~struck~~`, `` `code` ``, code blocks, `||spoiler||`, links, @names; a small bar over selected text. One to three emoji alone are shown large.

### 3.2 Menus
| Where | Items |
|---|---|
| Chat row (right-click, long-press) | Pin / Unpin, Mute… / Unmute, Mark unread / read, Archive / Take out, Empty chat…, Delete chat… or Leave group…, Block… |
| Conversation header "…" | Search, Mute…, Wallpaper…, Select messages, Empty chat…, Block… / Report… or Leave group… |
| Message (right-click, hover button, long-press) | six reactions and more, Reply, Edit, Copy, Copy link, Pin, Forward, Select, Seen by…, Report…, Delete… |
| Photo viewer | arrows, zoom, download, show in chat, forward, delete |
| Group member | Message, Profile, Make admin / Not an admin any more, Make owner…, Remove… |
| Write button | Search people, New group, My notes |

### 3.3 Popups
New message; New group (people, then name, picture, wallpaper, what everyone can do); group settings; add people; group link (how long, how many, ask first, QR); mute; wallpaper; forward (with a line); delete; empty; leave; block; report; make a poll or quiz; send later; before-sending photos (caption, order, as file); seen by; emoji; keyboard shortcuts.

### 3.4 Requests
Straight in when the other person follows you or you have talked before. Otherwise one message, words only, waits under "want to talk to you": Accept, Delete, Block. Nothing tells the sender it was read or refused. Being put in a group by a friend works at once; by anybody else it is an invitation. New friends show up in the list as "You're friends now. Say hi first."

### 3.5 Groups
Up to 200 people. Owner, admins, members. What members may do: write, send photos and files, add people, pin, change name and picture. Link with an end, a number of uses, and "ask first". New people see what was said from the moment they joined. When the owner leaves, the oldest admin (else the oldest member) becomes owner.

### 3.6 Also
My notes (a chat with yourself), forward to several, polls (hidden or open, several answers, quiz), voice with a drawn wave, pinned messages (5), seen by (groups under 100, seven days), search everywhere and in one chat with n of N, shared photos / files / links / voice, undo after archive, delete and leave, shortcuts (Ctrl+K search, Alt+↑/↓ chats, Esc closes one thing at a time).

Not now: own folders, topics, slow mode, bots, channels, stories, secret chats, calls, round videos, GIF search, stickers.

## 3b. Body doubling, inside /social

Asked for on 2026-12-25: "instead of it being /message make it /social & also body doubling … enhance & change it … redesign it, change concept if necessary … seamless".

**One place, /social.** One entry in the menu. `/message` and `/body-doubling` lead there. Left: the people and groups you talk to, with "Today" always first. Right: today's photo until you open a chat.

**What changes in the concept.** The photo stays: one a day, whoever showed up is in it in colour, everybody else is a pencil sketch. New is how you show up and where the rest happens.
1. **Doing something together** is the heart of it. "What do you want to get done?", in your own words (the washing up, an email, a chapter), 15, 25 or 50 minutes, with one friend, a group, or whoever of your friends comes. The clock starts at once. The place next to you is a pencil sketch until a friend takes it, so nobody waits and nobody is stood up. It is quiet until it rings. Then: Done, Nearly, Not today. This is the loop that works in body doubling (say it, do it next to somebody, say how it went), without strangers, cameras or appointments.
2. **It counts.** Ten minutes or more of it gets you into today's photo, whatever you did. So does your own daily goal in the feed, as before.
3. **It stays.** Every time leaves a print in your chat: the two of you, the place, what each of you did.
4. **Everything between friends is in your chat with them**, not on a separate board: a nudge and its excuse, flowers, a present, a promise with both sides counting, true or nonsense, picking each other's outfit. They are cards among the messages; you answer them there, react to them, talk about them.
5. **Groups have their own photo** every day, on Today and in the group's panel.

Pages: Today (headline, photo with one button under everybody, the "What do you want to get done?" bar, group photos and prints), the clock (a chat's place with everybody standing in it), a small clock in the corner on every other page of Undone while it runs. Designs: Figma file, mocks 7 to 9.

Rules: never which lesson or cohort; what somebody writes under "doing" is seen only by the people in it and those who may join; leaving is silent; no gems on the page; words are Start, Join, Keep me company.

## 4. How it works

- `GET /api/chat` opens the page; `GET /api/chat/sync` returns only what changed since a cursor, for all chats and the open one, in one request. It must cost one cheap query when nothing happened.
- The page asks every 1.5 s while somebody is writing or wrote in the last 30 s, 3 s while the tab is used, 10 s after two minutes, 30 s after ten, not at all when hidden (once on return). This keeps the database asleep when nobody talks.
- Sending is shown at once with a client id; the server answers with the same id. Failed ones stay with "Try again" and "Delete".
- Every change to a message bumps `Message.updatedAt`, every change to a chat bumps `Channel.updatedAt`, mine bump `ChannelUserState.updatedAt`: that is what sync reads.
- Files are stored in MongoDB GridFS and read through `/api/chat/files/<id>`, which checks membership each time. Profile and group photos are 512px webp under `/api/people/photo/<id>`.
- Scheduled messages have no timer: the first sync of that chat after the time sends them.
- Every write checks membership, block, group rules, restriction and rate limit on the server.

## 5. Phases

1. **Ground**: tables, contracts, art. Done when the SQL runs twice without an error and friendships became follows.
2. **People, server**: follows, privacy, profile, search, suggestions, badges, photo, username. Done when tests cover every tie and every audience.
3. **Chat, server**: home, sync, messages, actions, groups, links, requests, files, search. Done when tests cover each action and each refusal.
4. **People, pages**: `/u/<username>`, `/people`, hover card, follow button, editing, settings, collection, badge toast.
5. **Chat, page**: store, list, conversation, writing.
6. **Chat, menus and popups**: everything in 3.2 and 3.3, panel, viewer.
7. **Joining up**: sidebar, light theme, body doubling, notifications, old page and its code removed, seed data.
8. **Check**: walk through it as four people on desktop and phone, compare with the designs, score, fix until 8 of 10 or better; tests, types, lint, build.

## 6. Walk-through that has to work

Maya searches "sam" → opens Sam's page → Follow → Requested. Sam sees "Maya wants to follow you" → Be friends. Both now see each other in Messages under "You're friends now". Maya taps "Hey Sam" → it is in Sam's list within two seconds → Sam reacts, replies, sends a voice note. Maya makes "Night owls" with Sam, Kai and Nora, picks the night wallpaper, copies the link. Tom opens the link, asks to join, Maya lets him in. Poll. Photo. Pin. Mute. Leave. Lena, a stranger, writes to Maya: one line under "want to talk to you"; Maya accepts. Arjun is blocked by Maya: he cannot find her, open her page or write.
