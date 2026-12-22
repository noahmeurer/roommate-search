# Roommate Review

Roommate Review helps households find a new roommate by automatically importing applications from WGZimmer and Flatfox, two widely used sites for finding a room in Zurich. Everyone in the household sees new applicants in the order they arrive and can track how many applications are coming in. Roommates can read the original messages, swipe to vote, and see how candidates rank on a shared dashboard.

<p>
  <a href="docs/images/applicant-review.png"><img src="docs/images/applicant-review.png" width="22%" alt="Mobile applicant card with Dislike, Skip, and Like controls"></a>
  <a href="docs/images/household-dashboard.png"><img src="docs/images/household-dashboard.png" width="74%" alt="Household dashboard with application volume, review coverage, and candidate rankings"></a>
</p>

## Deployment

Vercel hosts the Next.js app. Supabase handles invite-only sign-in and stores applications, messages, and votes.

During an active search, an hourly automation on the OpenAI platform starts the intake agent. The agent calls the app’s authenticated Model Context Protocol endpoint to read new Gmail messages and save applicant cards.
