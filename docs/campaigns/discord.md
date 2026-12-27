# Discord (#1420)

A bot publishes social deliveries in the text and announcement channels and the forums of the event's
Discord server. It is one more network of [Social posts](./social-posts.md): the same approval, schedule and
rules against duplicates. Everything here is optional.

## Setting it up

Nothing about an event is in the code. The bot belongs to the deployment and the server to the edition.

| Step | Who | Where |
|---|---|---|
| Create an application with the name and picture that people will see as the author. Turn on two-step verification in the account that owns it | Whoever deploys | [Discord's developer portal](https://discord.com/developers/applications) |
| In Bot, get its token with Reset Token. No privileged intent is needed | Whoever deploys | The same |
| Set `DISCORD_BOT_TOKEN` in `api` and `worker`, as a [secret](../env-vars.md) | Whoever deploys | The deployment |
| Invite the bot with the button, which already asks for its permissions | Someone with Manage Server in Discord | Event settings, Discord |
| Choose the server | `event:manage` | The same |
| Let the bot see and write in the announcements channel, where usually only the team can | Someone with Manage Channels in Discord | The channel's permissions |

An announcement channel (the one other servers can follow) needs Community turned on in the server. A
text channel where only the team and the bot can write works the same for this.

**Each environment has its own bot**, in its own test server. The token is what keeps them apart: with
a copy of production's database, staging's bot is not in production's server and cannot see it.

If the token leaks, Reset Token cancels it at once. It only lives in the environment: it is never in the
database, an answer of the API, a log or the audit.

## The server of an edition

Table `discord_settings` (migration `1062_discord.sql`), one row per edition. `GET` and `PUT
/api/campaigns/discord` read and change it with `event:manage`, and it is audited. Only a server where the
bot is can be chosen. Without one, or without the token, Discord does not appear among the channels.

## The role of the sponsors (H43)

Optional, in the same settings: a channel and a role. The bot leaves a message with a button in the channel, and
whoever represents a company gets the role without anybody of the team doing it by hand.

1. They press the button. Discord calls `POST /api/discord/interactions`, and the answer, which only they see, has a
   link to `/discord-role` that lasts two hours. hackOS signs it with their Discord account inside.
2. They sign in to hackOS there, check that both accounts are theirs and confirm.
3. If their account represents a company of the edition, they get the role at once. If not, whoever has
   `sponsors:manage` gets a notification, once, and the role arrives by itself when they are added to one.

The link proves whose Discord account it is, because Discord only shows it to who pressed the button. So nobody types
a username, and nobody can ask in the name of another person. A Discord account belongs to one hackOS account
and the other way round; asking again from another Discord account moves the role to it.

Table `discord_sponsors` (migration `1065_discord_sponsors.sql`) has who asked and the role that each one has from
hackOS. Who should have it is never stored: it follows from `sponsors`. The worker `discord-sponsor-roles` compares both
every minute and gives or takes the role, so it also goes away when somebody leaves the company or deletes their
account, moves when the edition chooses another role, and arrives late but arrives if Discord was down.

- **Turning it off** takes the button away. Who already has the role keeps it while they represent a company.
- **A finished edition** changes nothing any more: its roles stay in Discord until somebody deletes them there.
- **A role taken away by hand in Discord** is not given back until the person asks again.

### What it needs

| What | How |
|---|---|
| The bot can manage roles | The settings give an invitation with that permission. The usual one does not ask for it |
| The bot's role is above the one of the sponsors | Someone with Manage Roles moves it, in the roles of the server. The ones above are not offered |
| Discord can call hackOS | `BETTER_AUTH_URL` is public and has HTTPS. hackOS tells Discord the address by itself when this is turned on, and Discord checks it then: `discord_cannot_reach` if it fails |

A role that gives power over the server (administrator, or managing, kicking, banning or timing out) is never offered, because people
get this one by themselves.

Every call of Discord is signed with the key of the bot's application (Ed25519). One without that signature, or more than five minutes old,
answers 401.

## Channels

| Channel | In `GET /api/campaigns/channels` |
|---|---|
| Text or announcement, and the bot can write, attach files and read the history | `connected` |
| The same, without one of those permissions | `needs_reconnection`: the bot has to be given permission in the channel |
| The bot cannot see it | Not listed, so a private channel's name is not shown to whoever prepares campaigns |
| Forum | Like a text channel, with `forum`: its tags and whether it takes no post without one |
| Voice, stage or thread | Not listed |

The permissions are [worked out as Discord does](https://docs.discord.com/developers/topics/permissions#permission-overwrites),
from the roles of the bot and what each channel changes. Reading the history is required because
Discord answers an empty list without it, and that would read as "it was not published".

A moderated tag is only listed when the bot can manage threads. Discord refuses the whole post for one that
the bot may not use, and the invitation does not ask for that permission.

## A message

- Up to 2,000 characters, 10 files, 20 MB each and 25 MB together. Discord's own Markdown works.
- The files travel inside the message, so nothing is at Discord before its time.
- Only the roles and people [chosen in the post](#who-gets-a-notification) are notified: `@everyone`, a role or a person written in the text notify nobody.
- It is `published` as soon as Discord answers.

## A post in a forum

Everything above, and `thread` in the `post` of the delivery (columns `title` and `tags`, migration
`1063_campaign_post_threads.sql`):

- `title`, up to 100 characters and required. The text is the first message of the thread.
- `tagIds`, up to 5 when it goes out. They come back as `tags`, with their names. One that the forum does not have answers 400
  `campaign_forum_tag_unknown`.

Discord says nothing about a tag that somebody deleted from the forum: it publishes the post without it. So hackOS
stops the post with `tag_unavailable`, until a person takes the tag away.

## Who gets a notification

`mentions` in the `post` of the delivery (column `mentions`, migration `1064_campaign_post_mentions.sql`): up to
10 roles or people, each with its `kind`, its `id` and the name it had when it was chosen. They are named in
a last line after the text, because Discord only notifies who is named, and that line counts towards the 2,000 characters.

- **Roles.** Each channel of the list has in `roles` the ones that the bot can notify there: the ones that anybody
  can mention or, if the bot may mention everyone in that channel, all of them. The invitation asks for that permission.
  The role of everyone and the ones of other bots are never listed.
- **People.** `GET /api/campaigns/discord/people` finds them by how their username or their name in the server
  starts. Nothing of a search is stored. Only the id and the name of who is chosen are.

A role or a person that cannot be notified answers 400 `campaign_mention_unknown`. If a role is deleted or closed to
the bot later, `mention_unavailable` stops the post until somebody takes it away. Somebody who leaves the server
does not stop it: nobody gets that notification.

`@everyone` cannot be sent at all: `allowed_mentions` never allows it, and its role, whose id is the one of the server, is refused.

## Against duplicates

The [reconciliation rule](./social-provider.md#reconciliation-rule) has two nets here:

1. Each attempt sends a `nonce` made from its key, with `enforce_nonce`. Discord then answers a repeated call
   with the message it already has. It promises this for "the past few minutes": in a test of
   2026-12-27 it held after 4 minutes and not after 5.
2. So before repeating anything, hackOS reads the channel from the time of the call and looks for a message of the
   bot with the same text and number of files. Invisible characters and accents do not count, because
   Discord drops some of them, and an emoji of another server counts by its name, which is all that
   Discord keeps. One is ours. None, having read everything, means that it
   was not published. Two alike, more than 100 messages or a channel the bot cannot read leave it in
   doubt, and a person decides.

Two posts with the same text in the same channel at the same moment could be taken for each other.

A forum ignores the `nonce`: the same call twice opens two threads. There only the second net is left, and it
looks for a thread of the bot with the same title since the call. It reads the open threads first and then
the closed ones, so one that somebody closes meanwhile is still found.
