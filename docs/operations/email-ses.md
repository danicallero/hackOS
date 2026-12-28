# Production mail with Amazon SES (H52)

How to send hackOS mail from Amazon SES with the DNS of `hackudc.com` in Cloudflare, without touching
the mail of the main domain. Only production uses SES. Staging keeps Mailpit or its current relay.

## Two senders

| Mail | Templates | Sender |
|---|---|---|
| Account and admission | `auth.*` (verify the address, reset the password, invitations, removal PIN), `application.decision*`, `application.confirmation*`, `application.returned` and `application.duplicate*` | `no-reply@auth.hackudc.com` |
| Notifications | Everything else: queue, announcements, reminders | `no-reply@updates.hackudc.com` |

- **Separate reputation.** A complaint or a bounce on a mass announcement does not hurt the delivery
  of account verification, which is the one that leaves people locked out.
- **The main domain stays out.** `hackudc.com` (website, team mailboxes, Mailcow) gets no SES record.
  Its SPF, DKIM and MX do not change.
- To use other subdomains, change them here and in the environment variables.

`senderFor` in `apps/api/src/modules/notifications/channels/email.ts` picks the sender from the
template. Without `MAIL_AUTH_FROM_ADDRESS`, as in staging and development, everything leaves from
`MAIL_FROM_ADDRESS`.

## 1. Identities in SES

The account's region is Stockholm (`eu-north-1`). For another one, change it in the MX records and in
`SMTP_HOST`. Do this twice, once per subdomain (`auth.hackudc.com`, `updates.hackudc.com`):

1. **SES → Configuration → Identities → Create identity → Domain.**
2. Write the subdomain, not `hackudc.com`.
3. Choose **Easy DKIM** with RSA_2048 and DKIM signatures enabled.
4. Select **Use a custom MAIL FROM domain** with `bounce.auth.hackudc.com`
   (`bounce.updates.hackudc.com` for the other one) and **Reject message** if the MX fails. This
   aligns SPF with the visible domain, which DMARC requires.
5. Create the identity. SES shows the DNS records it needs.

## 2. DNS records in Cloudflare

Add these for each subdomain in **DNS → Records**. All of them need the **grey cloud (DNS only)**: a
proxied record breaks the verification.

| Type | Name | Content | Priority |
|---|---|---|---|
| CNAME | `<token1>._domainkey.auth` | `<token1>.dkim.amazonses.com` | |
| CNAME | `<token2>._domainkey.auth` | `<token2>.dkim.amazonses.com` | |
| CNAME | `<token3>._domainkey.auth` | `<token3>.dkim.amazonses.com` | |
| MX | `bounce.auth` | `feedback-smtp.eu-north-1.amazonses.com` | 10 |
| TXT | `bounce.auth` | `v=spf1 include:amazonses.com ~all` | |
| TXT | `_dmarc.auth` | `v=DMARC1; p=none; rua=mailto:dmarc@hackudc.com` | |

Repeat with `updates` instead of `auth`, which has three other DKIM tokens. Copy the exact tokens and
the MX region from the identity's page. Cloudflare adds the domain to the name by itself: write
`x._domainkey.auth`, not the full name.

- **Do not change** the SPF (`TXT hackudc.com`), MX, DKIM or `_dmarc` of the main domain. SES needs
  nothing there.
- DMARC starts at `p=none`, which sends reports and blocks nothing. When the reports (`rua`) come
  clean for one or two weeks, raise it to `p=quarantine`. Somebody must read `dmarc@hackudc.com`.
- Subdomains without a record inherit the DMARC of the main domain (`dig TXT _dmarc.hackudc.com`).
  `_dmarc.auth` and `_dmarc.updates` replace it for them.
- The identity becomes *Verified* in minutes. If it does not, check that the CNAME records are not
  proxied.

## 3. Leave the sandbox

SES starts limited to verified addresses, until it approves the account.

1. **SES → Account dashboard → Request production access.**
2. Type: *Transactional*. Explain the case: account mail and notices to people who signed up for a
   hackathon themselves, the expected volume per day and at the peak, that each message follows from
   something the person did, and that bounces and complaints are suppressed.

## 4. Bounces and complaints

SES suspends accounts above roughly 5 % bounces or 0.1 % complaints.

1. **Account dashboard → Suppression list settings:** turn on account-level suppression for *Bounces*
   and *Complaints*. SES then stops sending to those addresses by itself.
2. Create a **configuration set** (`hackos-production`) with an *SNS* event destination for *Bounce*
   and *Complaint*, and subscribe your address to it. The app names the set in every message through
   `MAIL_SES_CONFIGURATION_SET`.

hackOS does not import those events: only the SES suppression list acts on them, and an address that
bounces is not marked in the database.

## 5. SMTP credentials

1. **SES → SMTP settings → Create SMTP credentials.** It creates an IAM user and shows the SMTP user
   and password only once.
2. Limit its policy to `ses:SendRawEmail` on the two identities and the configuration set, not `*`.
3. The endpoint is `email-smtp.eu-north-1.amazonaws.com`, port `587` (STARTTLS).

## 6. Production variables

In `/etc/hackos/hackos.env` ([what each one does](./env-vars.md#mail)):

```
MAIL_FROM_ADDRESS=no-reply@updates.hackudc.com
MAIL_FROM_NAME=HackUDC
MAIL_AUTH_FROM_ADDRESS=no-reply@auth.hackudc.com
MAIL_AUTH_FROM_NAME=HackUDC
MAIL_REPLY_TO=hackudc@gpul.org
MAIL_SES_CONFIGURATION_SET=hackos-production
SMTP_HOST=email-smtp.eu-north-1.amazonaws.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=<SES SMTP user>
SMTP_PASS=<SES SMTP password>
```

`MAIL_REPLY_TO` sends the answers to a real mailbox, because filters penalize a sender that nobody
can answer. The footer of each message names it as the contact address too.

In staging, leave `MAIL_AUTH_*`, `MAIL_REPLY_TO` and `MAIL_SES_CONFIGURATION_SET` unset.

## 7. Check before opening

1. On the website, **Avisos → Enviar correo** (needs `notifications:send`) sends one message to any
   address from the notifications sender and shows the relay's answer.
2. Send one to a Gmail account. **Show original** must say `SPF: PASS`, `DKIM: PASS` with
   `d=updates.hackudc.com` and `DMARC: PASS`.
3. Trigger an account message (resend the verification) and check that it comes from
   `auth.hackudc.com`.
4. Try [mail-tester.com](https://www.mail-tester.com) and an `@udc.es` account. UDC mail goes through
   Exchange Online: if it does not arrive, ask their IT service to allow `auth.hackudc.com` and
   `updates.hackudc.com` and to run a *message trace*.

## 8. Start and watch

- Start with a low volume, because new subdomains have no reputation. Send account mail first and
  leave a few days before a mass message.
- Watch **SES → Reputation metrics** and the DMARC reports.
- The event reminder (`event.reminder`) is the largest send. See
  [mass messages](./big-event-readiness.md#mass-messages).

## Gmail's Promotions tab

Gmail sorts by sender (what that domain usually sends) and by content. Announcements and reminders all
leave from `updates.`, so Gmail learns it as a bulk sender. To keep the admission mail out of there:

- It leaves from `auth.`.
- Subjects describe and do not sell: "Your application to X has been accepted", without exclamation
  marks.
- There is no invisible padding after the preheader (`&zwnj;&nbsp;…`), which marks marketing tools.
- Confirming is the main button and declining is a secondary one with a border.

Gmail still decides for each person. If a message lands in Promotions, check in **Show original** that
`From` is `auth.` and that SPF, DKIM and DMARC pass.
[Google's guide for senders](https://support.google.com/mail/answer/81126).
