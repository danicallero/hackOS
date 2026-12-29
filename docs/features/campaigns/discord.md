# Discord (#1420)

A bot publishes social deliveries in the text and announcement channels and the forums of the event's
Discord server. It is one more network of [Social posts](./social-posts.md): the same approval, schedule and
rules against duplicates. Everything here is optional.

While the deployment has its token, the bot also [shows as online](#online-all-the-time) in the server.

## Setting it up

Nothing about an event is in the code. The bot belongs to the deployment and the server to the edition.

| Step | Who | Where |
|---|---|---|
| Create an application with the name and picture that people will see as the author. Turn on two-step verification in the account that owns it | Whoever deploys | [Discord's developer portal](https://discord.com/developers/applications) |
| In Bot, get its token with Reset Token. No privileged intent is needed | Whoever deploys | The same |
| Set `DISCORD_BOT_TOKEN` in `api` and `worker`, as a [secret](../../operations/env-vars.md) | Whoever deploys | The deployment |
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

## Commands

The bot puts them in the server that the edition has chosen. Discord shows their names in Spanish to who uses it in
Spanish. It has no Galician.

| Command | What it answers | Who sees it | When it is there |
|---|---|---|---|
| `/schedule`, `/horario` (H47) | What is on now and everything that starts next | The channel | Always |
| `/challenge`, `/reto` (H45) | A challenge, its company and its prizes. Discord offers the list while the person writes | The channel | Always |
| `/queue`, `/cola` (H38) | The turns of the person: step, place, wait and room, the same as in the web and the app | Only that person | While roles are given |
| `/role`, `/rol` (H43) | [Gives the person their roles](#roles-for-sponsors-and-the-team-h43) | Only that person, and the channel if a role is new | While roles are given |

- **What the channel sees** is what anybody can see without an account. An activity for some roles only is not in
  `/schedule`, whoever asks (H59).
- **`/queue` needs a linked account**, and the page that links it from Discord is only open while the edition gives roles. Without one the answer has
  the same link as `/role`, and it changes by itself when they link it in the next 15 minutes.
- **The language** is the one of the person's Discord, and the times are the ones of the event.

Discord has to be able to call hackOS: `BETTER_AUTH_URL` is public and has HTTPS. hackOS tells Discord the address and
adds the commands by itself, each time the settings are saved and every hour, in case the bot was invited again or the
address changed. If Discord cannot call it, the settings say that the commands do not work (`answersCommands`).
Campaigns are published all the same, but no role can be turned on: `discord_cannot_reach`.

Discord signs every call with the key of the bot's application (Ed25519). `POST /api/discord/interactions` answers 401 to
one without that signature or more than five minutes old. The code is in `campaigns/discord-commands/`.

## Roles for sponsors and the team (H43)

Optional, in the same settings: which role of the server company representatives get, and which one goes with each role
of hackOS (H8), such as mentor, volunteer or organizer. hackOS decides and Discord only shows it. A role put by hand in
Discord gives nothing in hackOS.

1. The person types `/role` in the server (`/rol` with Discord in Spanish).
2. Without a linked account, the answer has a link to `/discord-role`. The same page opens from the security section of
   the profile. They sign in to hackOS there and continue with Discord, which asks them to accept that hackOS reads who
   they are.
3. They get every role that corresponds at once. The page celebrates it and takes them back to the channel, where the
   answer of the bot now says which roles they have.

With a linked account, `/role` checks the roles and answers without leaving Discord. Only the person sees these answers.
When a role is new, the bot also tells the channel, with nobody notified.

| In Discord | Who gets it |
|---|---|
| The role of company representatives | Who has a row in `sponsors` for a company of the edition |
| The role paired with one of hackOS | Who holds that role of hackOS in the edition |

A person can get several. Two roles of hackOS can give the same one, and it goes away when neither corresponds. The
pairs are in `discord_role_pairs` (migration `1071_discord_role_pairs.sql`), with the name and color that each role had
in Discord the last time that hackOS asked, at most an hour ago.

**Why a sign-in and not the link of the bot.** A link can be passed to somebody else, and then their role would go to
another Discord account. Signing in to Discord (OAuth2, scope `identify`) is the proof, and the link of the bot is
the same for everybody. The `state` belongs to the person who started, and lasts 15 minutes. The token of Discord is
used once and is not stored.

**Linking it for the public profile.** The account can also be linked from the editor of the
[public profile](../public-profile.md), on the web and in the app, and also while the edition gives no roles: only the
bot and `DISCORD_CLIENT_SECRET` are needed. Discord always returns to `/discord-role`, and the `state` says where that
page goes on to. When the mobile app started it, `apps/web/src/proxy.ts` passes the answer to
`hackos://discord-callback` untouched and the app finishes under its own session.

A Discord account goes with one person and the other way round. To change it, they unlink it in their profile. The last
person who signs in to it keeps it, so
nobody is left out because they once used the wrong account of hackOS.

### Keeping it up to date

`discord_accounts` has the account of each person, for every edition. `discord_held_roles` has what hackOS gave in one
edition. Who should have a role is never stored: it follows from `sponsors`, `user_roles` and the pairs. The worker `discord-roles` compares both every minute, so a role also goes away when it stops
corresponding, the account is unlinked or the person deletes theirs, and it moves when the edition chooses another one.
It never touches any other role.

- **Using the command again**, or opening the page, checks the roles and gives back one that somebody took away by
  hand in Discord.
- **Somebody who is not in the server** gets their role after they join, in an hour at most, or at once from the page.
  Who leaves the server and comes back opens the page again.
- **Turning a role off** gives no more. Who already has it keeps it while it corresponds to them.
- **A finished edition** changes nothing any more: its roles stay in Discord until somebody deletes them there.

### What it needs

The settings say what is missing, and it cannot be turned on until then.

| What | How |
|---|---|
| The bot can manage roles | The settings give an invitation with that permission. The usual one does not ask for it |
| The bot's role is above the ones it gives | Someone with Manage Roles moves it, in the roles of the server |
| `DISCORD_CLIENT_SECRET` | In Discord's developer portal: the application of the bot, OAuth2, Client Secret |
| The address of the page | In the same place, Redirects: `WEB_URL` followed by `/discord-role` |
| Discord can call hackOS | As for every [command](#commands). `discord_cannot_reach` if it cannot |

The list of roles says which ones cannot be chosen and why. Nobody can get a role that is above the bot. A role of
hackOS can give any other, also one that is administrator, and the settings warn about it: whoever can give that role in
hackOS then decides who runs the server. Company representatives never get a role that is administrator or can manage
part of the server (kick, ban, time out, mute, deafen or move people in voice, notify everyone, or manage channels,
messages, threads, nicknames, roles or webhooks), because each company chooses who represents it.

Discord waits three seconds
for the answer, so the queue `discord-answers` gives the roles and finishes it. For that hackOS keeps the token of the
answer in Valkey for 15 minutes, the time that Discord accepts it.

## Online all the time

Discord shows a bot as online only while it holds a connection to its
[Gateway](https://docs.discord.com/developers/events/gateway), a WebSocket. Everything else hackOS does goes by HTTP,
so the worker keeps that connection open only for this. It starts with the worker, whenever there is a
`DISCORD_BOT_TOKEN`, and does not depend on an edition being open or having a server: the bot belongs to the deployment.

The connection asks for no events (`intents: 0`), so it needs no privileged intent and hackOS ignores the few that
arrive. **Commands still arrive by HTTP.** Discord sends them one way or the other, never both, and
[an Interactions Endpoint URL chooses HTTP](https://docs.discord.com/developers/interactions/overview#preparing-for-interactions).
hackOS sets that address when it adds the [commands](#commands).

| What happens | What the worker does |
|---|---|
| Discord asks to reconnect, the connection is cut or a heartbeat gets no answer | Connects again in 1 to 2 seconds and resumes the same session |
| The session can no longer be resumed | Starts another |
| It fails again, or a session lasts less than 10 minutes | Waits twice as long each time, up to 5 minutes, with a random part. If Discord says how long to wait, at least that |
| Discord refuses the token, or closes with 4004 or 4010 to 4014 | Stops trying and writes `[discord] offline until the next start` in the log. Fix the cause and restart the worker |
| 100 or fewer of the 1,000 session starts of the day are left | Waits until Discord gives more. When they run out Discord cancels the token |

None of this stops the queues or publishing. Discord counts the starts of the day for the whole bot, so the worker asks
how many are left before each one: a worker that restarts again and again cannot use them up either.

During a deployment the old and the new worker are both connected for a moment, each with its own session. When a
worker stops it says goodbye, which ends its session at once, and waits one second at most for the answer.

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
10 roles or people, or `@everyone` and `@here`, each with its `kind`, its `id` and the name it had when it was chosen. They are named in
a last line after the text, because Discord only notifies who is named, and that line counts towards the 2,000 characters.

- **Roles.** Each channel of the list has in `roles` the ones that the bot can notify there: the ones that anybody
  can mention or, if the bot may mention everyone in that channel, all of them. The invitation asks for that permission.
  The role of everyone and the ones of other bots are never listed.
- **Everyone.** `kind: "all"` with the id `everyone`, who can read the channel, or `here`, who is also online. Only
  for something very urgent, and the page says so: publishing or scheduling the post asks for a confirmation of its
  own. The channel has `canNotifyAll` when the bot has the permission "Mention @everyone, @here, and All Roles" there. When it
  does not, the page says that it is missing.
- **People.** `GET /api/campaigns/discord/people` finds them by how their username or their name in the server
  starts. Nothing of a search is stored. Only the id and the name of who is chosen are.

Whoever cannot be notified answers 400 `campaign_mention_unknown`. If a role is deleted or the
bot loses the permission later, `mention_unavailable` stops the post until somebody takes it away: without the
permission Discord publishes the post all the same and notifies nobody (tried on 2026-12-27, in a channel and in a forum). Somebody who leaves the server
does not stop it: nobody gets that notification.

`allowed_mentions` only allows `@everyone` and `@here` when one of them is chosen, and Discord cannot allow just one. So
in that post the ones written in the text go out with an invisible character after the `@`, which leaves them without
effect. It also goes inside a word or an address, because there Discord notifies too. In a link the `@` goes out as `%40` instead, which
leads to the same page. The role of everyone, whose id is
the one of the server, is refused.

## Correcting a message

The bot can change its own message at any time, and Discord marks it as edited. The files stay, the line
with who is notified goes again, and nobody gets a second notification. Tried in a test server on 2026-12-27:

- In a forum the title goes first, in the same call that opens a thread that was closed: nothing inside a
  closed one can change. If anything fails after that, the correction is in doubt and can be sent again.
- Discord takes two new titles every ten minutes and then asks to wait. The same title does not count.
- In a thread that a moderator locked it answers `social_content_rejected`.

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
