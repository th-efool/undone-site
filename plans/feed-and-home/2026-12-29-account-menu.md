# The account menu, from a box of links to a card about you

Status: built (`ProfilePill`, `AccountButton`, `/settings`).

## What was wrong
- Five links for three places. "Settings" and "Plans, Family & MCP" had the same icon and led to two screens that did not know each other; "Find people" already lives on Social.
- It said nothing about the person except their email.
- It lay over the page's left column, and the face sat so low that the browser's own link address covered it.

## What others do
| Product | In it | Left out, or elsewhere | What we take |
| :-- | :-- | :-- | :-- |
| [Discord, computers](https://discord.com/blog/how-to-customize-your-discord-profile) | Banner, large avatar over its edge, name, status; settings is one gear | Everything about plans is inside settings | The shape: banner, face over the edge, name, something alive, few actions |
| [Discord, phones](https://discord.com/blog/you-bar) | A place of its own for you: profile, status, one way to settings | | The phone gets its own version, led by the person |
| [Slack](https://slack.com/help/articles/201864558-Set-your-Slack-status-and-availability) | Status, away, pause notifications, preferences | | Something that changes during the day belongs on top |
| [GitHub, 2025](https://github.blog/changelog/2025-09-04-profile-menu-enhancements-in-global-navigation/) | Status first | They took out links that were not about the person | Same cut: finding people is not about you |
| [Notion](https://www.notion.com/help/sidebar) | Workspaces, accounts, log out, settings | | Logging out stays one step away |
| [Linear](https://linear.app/changelog/2024-12-18-personalized-sidebar) | Settings in named groups | | Settings gets two groups, "You" and "Undone" |
| [Spotify](https://support.spotify.com/us/account_payment_help/account_help/how-to-log-out) | Phones: log out at the bottom of settings; computers: in the menu | | |
| [Apple, sheets](https://developer.apple.com/design/human-interface-guidelines/sheets.md) | People expect to pull a sheet down to close it | | Follows the finger, and still has a close button |

Steam and Arc: nothing solid enough to cite was found, so nothing here rests on them. No product's sources described every item of its menu; the table only says what they did.

## Three directions
- **A, postcard (built).** My drawn character in my place as the banner, my face over its edge, name, the streak with the last seven days, then three rows.
- **B, user panel.** A navy bar like Discord's, with three icon buttons. Smallest, but the icons have no words, and log out sits a finger's width from settings.
- **C, ticket.** The streak as a huge number on amber. Striking on day 12, unkind on day 0, and it is about the number and not the person.

A won because the character, the place and the streak exist already and belong to the person, every action keeps its word, and it works in dark by changing colours only.

## Decisions
- Rows: Your profile, Settings, Log out. Plan, family and Claude/MCP are sections of the one Settings screen, each with an address (`/settings/plans`, `/settings/family`, `/settings/mcp`); every older link still opens the right one.
- Email is not on the card, where anybody looking over a shoulder reads it. It is in Settings, Account.
- No status or "online" dot: the app has no status to set, and a dot that says I am here tells me nothing.
- The last seven days are information, not a button. Play and Social are one click away on the rail.
- The live part is asked for when somebody reaches for the button, never on every page.
- Guests share one account, so they see no days: a pencil drawing, one line, and one button to an account.
