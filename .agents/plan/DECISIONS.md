# Confirmed decisions

## Scope

The household will use a private website to review applications for the open room. The app brings qualifying WGZimmer and Flatfox emails into a shared pool. Each roommate can swipe, revisit decisions, and see the household's progress. A ranked candidate list and a reference to the original email support later contact.

Contact management, replies, viewing scheduling, move-in timing, attachment file handling, cross-platform merging, and a shared applicant status pipeline are outside this version.

## Frontend hosting and theme

Host the browser app on Vercel Hobby with an available project-name address under `vercel.app`. Supabase provides the database and authentication.

Use a simple, mostly black-and-white theme inspired by the supplied Hinge reference. Use strong type, generous space, and restrained accents for actions, the Female tag, and chart series. Keep the visual design specific to reviewing roommate applications.

## Inbox intake

An OpenAI Agents API automation starts a fresh hosted agent session hourly, including while the desktop computer is off. The agent judges each email individually using a prompt and examples. It accepts genuine WGZimmer or Flatfox applications with meaningful personal details. Generic availability or viewing requests, listing notices, promotions, and unrelated mail are ignored. An ignored email receives a short, free-text reason. The intake workflow retries technical failures separately.

Use the local, ignored `private/INTAKE_SYSTEM_PROMPT.md` as the agent's system prompt.

Ignore applications when the applicant states that they are 30 or older. These emails stay in the private intake records and qualify for the Gmail read update. An unstated age leaves the application eligible under the other rules.

Gender has no effect on whether a profile enters the queue. The card shows a small, light-pink “Female” tag when the applicant clearly identifies themselves as female or as a woman, or explicitly says they are not a guy. Leave the tag unset when the wording is vague.

The custom Model Context Protocol (MCP) server provides `get_unprocessed_emails` and `save_email_decision`. The first tool supplies each email's identifier, headers, body, received time, attachment presence from mailbox metadata, and whether the verified conversation already has a card. The second saves the agent's decision, checks for a duplicate, links accepted messages to a card, and handles the Gmail read update. Database records determine what the agent still needs to process, regardless of Gmail read status. Gmail marks an unread accepted or clearly ignored application email as read once its result is saved. Unrelated mail keeps its Gmail read status. The initial import includes existing emails for both active listings from their respective posting dates, regardless of Gmail read status.

An ignored email stays in the private intake records and never enters a card or the Dashboard. A later qualifying email from the same conversation can create a card. The earliest qualifying email sets the received date and counts as one application. Additional qualifying messages from the same conversation appear in received order and preserve existing votes. The card can indicate that it has an update. Keep a follow-up that shares a presentation link or an attachment for an existing card in the same verified conversation, even if it adds no written introduction. Preserve the full message and its links. When an attachment is present, show a separate notice on that message. Use only the attachment presence reported by Gmail metadata and leave the file unopened in Gmail.

## Accounts and cards

Supabase Auth provides invite-only personal accounts. The organizer generates and manually shares a one-time invitation link. Each roommate sets a password and uses it to sign in. For password recovery, the organizer generates and manually shares a recovery link. Household membership records track display name, organizer or roommate role, and active access.

The applicant's name is the main heading at the top of the card, below the round source logo. The logo is centered along the top edge and slightly overlaps the card. Show a whole-number age and one short title-case field for work or studies below the name. Display an em dash (—) in either field when its value is absent. Store the full received timestamp and show a short date such as “Dec 1” in small type at the top right.

Use the name the applicant gives in their message. If they give only a first name or nickname, keep the surname supplied by the listing notification when it clearly belongs to the same person. For Flatfox, use the subject when it names the applicant and the applicant's sender display name otherwise. For WGZimmer, use the name in the introductory line at the start of the email body.

Cards use a consistent height based on Jan Habegger’s original card, with aligned profile fields and a scrollable summary when its text exceeds the available space. The summary states a few personal facts in direct, natural sentences. Work or studies, interests, and shared-living experience are examples. A summary can be short and leave out topics the applicant did not cover. Keep the focus on the person and leave the Female tag to the card. Move-in timing and viewing availability stay out of the extracted fields and summary. The expanded card shows the accepted text in the original language, including links and contact details the applicant wrote in the body, with only minimal formatting changes. On messages with an attachment, the expanded card shows “Attachment included” beside the original message.

## Swipe and My Decisions

The bottom buttons are Dislike, Skip, and Like, in that order. Swiping left or right also records Dislike or Like. Skip and Undo are tap-only. Undo sits in the top left of the swipe screen and restores the previous state and card. It works after a refresh or on another device. If the decision has changed elsewhere, the app asks the user to refresh before applying an outdated undo.

Each roommate starts with the oldest qualifying applications first. A skipped card stays undecided and moves to the end of the queue as it exists at that moment. New applications join behind every card already in the queue, including earlier skips. If the roommate skips a card again, it moves behind the new arrivals. The order survives a refresh or a break between sessions.

**My Decisions** places a sliding **Liked / Disliked** toggle above a single collection of cards. The selected setting shows only its matching cards, newest decision first. Tapping a card on Swipe, My Decisions, or the expanded Dashboard ranking opens its original messages in the same centered, scrollable dialog. Swipe cards keep their gray border and underline the applicant name when the opener has keyboard focus. On My Decisions and the Dashboard, the card border turns purple on hover, while its dialog is open, or when its opener has keyboard focus. The expanded Dashboard card uses the shared source logo and shadow. Opening a dialog focuses and highlights its close button. It fits desktop and phone screens and closes with the close button, Escape, or a click outside it. A roommate can change a vote from the card or return it to the queue. Every change updates the shared counts.

## Navigation and Scrolling

Keep the shared header visible while signed-in page content scrolls. On phones, align the brand and account button in the first row and center the three tabs in the second row. Fit the Swipe card and its actions on a typical portrait phone, with scrolling available on short screens or with larger text.

## Dashboard

One daily application volume chart shows WGZimmer and Flatfox series. It counts the earliest qualifying email for each application. Use Europe/Zurich local dates for the card and daily volume chart. A second chart has two groups, **Reviewed** and **Unreviewed**, with side-by-side bars for **Others** and **You** in distinct colors. Under **Others**, Reviewed means every other active roommate (everyone except the viewer) has a current Like or Dislike, and Unreviewed means at least one of them does not. When the viewer has no active housemates, every applicant is Unreviewed under Others. No minimum review count applies. Under **You**, use the viewer's vote only. A Skip remains unreviewed. Each series adds up to the number of applicants.

Every member can open **View Household** from the account menu. It lists the active members with their names, roles, and current Like and Dislike totals, without invitation, recovery, edit, or remove controls. Organizers keep **Manage Household**, which shows the same list and counts with the edit and remove controls. A Skip is not counted in a member's totals.

The candidate list sorts by likes, highest first. For an equal number of likes, fewer dislikes rank higher. For an equal number of likes and dislikes, sort by earliest qualifying email received. The Dashboard shows like and dislike totals before or after the viewer votes. The swipe cards omit vote totals. A viewer can see named votes for an applicant only while they have a current Like or Dislike for that applicant.

## Database design

Use one Supabase Postgres database. Supabase manages accounts in `auth.users`. The app uses seven household tables. Three private intake tables track mailbox progress, runs, and processed email. Identifiers are UUIDs except where a provider supplies its own identifier or an event needs a sequence. Store full timestamps as `timestamptz`. Fields marked optional can hold a database null. The browser renders the missing-value dash.

### Household and application tables

- **`households`** holds `id`, `name`, and `created_at`. Seed one household for this search. Its identifier scopes listings, applicants, and members.
- **`memberships`** holds `id`, `household_id`, `user_id` from `auth.users`, `display_name`, `role` (`organizer` or `roommate`), `active`, and `created_at`. Require a unique pair of household and user. An invitation establishes the account and membership. Sign-in alone does not grant household access. Revoking membership blocks subsequent app requests while retaining past votes.
- **`listings`** holds `id`, `household_id`, `source` (`wgzimmer` or `flatfox`), and `source_listing_id`. Require a unique household, source, and platform listing identifier. Use the source for the logo and Dashboard series.
- **`applicants`** holds `id`, `household_id`, `listing_id`, `source_conversation_key`, `display_name` (optional), `age` (optional positive integer), `work_or_studies` (optional text), `summary`, `show_female_tag` (boolean, default false), `first_accepted_received_at`, and `queue_order`. The conversation key is unique within a listing. Use the verified platform conversation identifier when available. Use a message-specific key when the worker cannot establish a reliable conversation match. Store the first qualifying introduction's card fields here. An accepted follow-up can add the Female tag when it supplies clear evidence. Assign an immutable `queue_order` when the card enters the shared pool. Process the initial import and each batch of new cards in received order.
- **`application_messages`** holds `id`, `applicant_id`, `body_text`, `received_at`, and `has_attachment` (boolean, default false). This table contains only accepted messages. The server sets `has_attachment` from Gmail metadata. Keep attachment files in Gmail and omit their contents from the intake tools and app. Order messages by received time and use the identifier to break ties. A card with more than one accepted message can show an update indicator. The private intake record maps each of these rows back to one Gmail message.

### Vote tables

- **`reviews`** holds `household_id`, `membership_id`, `applicant_id`, `state` (`undecided`, `liked`, or `disliked`), optional `queue_order_override`, optional `decided_at`, and `last_event_id`. The member and applicant pair is the key. A missing row is an unseen card. Queue undecided cards by the member's override when present and by the applicant's original order otherwise. Draw new applicant positions and skip positions from the same increasing database sequence, so each joins after every prior position. Clearing a vote makes it undecided and clears its decision timestamp. The latest state drives My Decisions, the queue, and all vote counts.
- **`review_events`** holds an increasing `id`, `household_id`, `membership_id`, `applicant_id`, a client-generated `operation_id`, an `action` (`like`, `dislike`, `skip`, `clear`, or `undo`), `surface` (`swipe` or `my_decisions`), optional `previous_state`, `previous_queue_order_override`, and `previous_decided_at`, `resulting_state`, optional `reverses_event_id`, and `created_at`. An absent previous state means the card was unseen. Enforce uniqueness of the operation within a member's history so a retry cannot record a second vote. Serialize writes per member and save the event and current review in one transaction. Undo uses the latest eligible swipe event, checks that the review still points to that event, restores the previous state, and returns the card to the front of the swipe queue. An undo references the event it reversed. Each event can be reversed at most once.

### Private intake tables

- **`mailboxes`** holds `id`, `household_id`, the dedicated mailbox's provider account identifier, optional `history_cursor`, and optional `last_successful_sync_at`. A cursor advances after the server has saved the discovered message identifiers. Store Gmail credentials with the remote intake service.
- **`ingest_runs`** holds `id`, `mailbox_id`, the hosted agent session identifier, `started_at`, optional `finished_at`, `status` (`running`, `completed`, or `failed`), and an optional short error. Use it to distinguish a successful empty run from a failed run. Counts come from linked finalized email records.
- **`inbound_messages`** holds `id`, `mailbox_id`, `gmail_message_id`, optional `gmail_thread_id`, `received_at`, optional `listing_id`, `outcome` (`pending`, `accepted`, or `ignored`), optional `is_application_email`, optional `ignore_reason`, optional `application_message_id`, optional `finalized_by_run_id`, optional `finalized_at`, and `gmail_read_sync` (`not_needed`, `pending`, or `done`). It also holds an attempt count, the next retry time, and an optional short technical error. Require a unique mailbox and Gmail message pair. A finalized row must record whether the email was an application. An accepted row must be an application and link to one accepted message. An ignored row must have a reason and no accepted message link. Keep the link to the accepted message unique. Store only intake metadata and the reason for ignored email. The app can locate the original accepted email through this mapping.

### Writes and access

Finalize an email and create or update its application in one database transaction. Concurrent saves use the unique message and conversation keys. A repeated save returns the recorded result. If an import finds an older qualifying message for an existing card, update its first received time and base profile while keeping its votes and accepted messages. Send the Gmail read update after commit and retry that operation on its own if needed.

Use household checks on all app data, with foreign keys that keep a listing, applicant, and voter in the same household. Protect browser-accessible tables with row-level security and restrict grants. Applicant text is available only to active members. Members can access their own review records. Dashboard totals and any named votes come from a scoped server query that enforces the viewer's own-vote rule. The browser has no direct access to private intake records or raw review history from other members. The intake service can write applicant and intake records. Review writes use the signed-in member's identity.

Start with indexes for applicant order by household and received time, message order by applicant, current reviews by member and decision time, votes by applicant, review events by member and sequence, and pending intake by mailbox and retry time. Derive the charts and rankings from the current data. The first version needs no separate tables for dashboard totals or shared applicant status.
