# Roommate Review

Roommate Review is an invite-only app for households choosing a new roommate. It imports applications from WGZimmer and Flatfox emails in Gmail. Roommates can swipe to like, skip, or pass on applicants, open the original messages, and revisit their votes. A shared dashboard shows review progress and ranks candidates by household votes.

<p>
  <a href="docs/images/applicant-review.png"><img src="docs/images/applicant-review.png" width="22%" alt="Mobile applicant card with Dislike, Skip, and Like controls"></a>
  <a href="docs/images/household-dashboard.png"><img src="docs/images/household-dashboard.png" width="74%" alt="Household dashboard with application volume, review coverage, and candidate rankings"></a>
</p>

The screenshots show fictional applicants from a local test run.

## Deployment

Vercel hosts the Next.js app. Supabase handles sign-in and stores applications, messages, and votes. A separate intake agent connects over the Model Context Protocol to process incoming Gmail messages.

For a new deployment, apply the migrations in `supabase/migrations`, disable public sign-up in Supabase, and use `.env.example` to configure the server environment in Vercel. The organizer invites other household members.
