export type Membership = {
  id: string;
  household_id: string;
  display_name: string;
  role: "organizer" | "roommate";
  active: boolean;
};
export type Source = "flatfox" | "wgzimmer";
export type View = "swipe" | "liked" | "disliked" | "dashboard";
export type ReviewAction = "like" | "superlike" | "unsuperlike" | "dislike" | "skip" | "clear" | "undo";
export type Message = { id: string; received_at: string; body_text: string; has_attachment: boolean };
export type Card = {
  id: string;
  display_name: string | null;
  age: number | null;
  work_or_studies: string | null;
  summary: string;
  show_female_tag: boolean;
  received_at: string;
  source: Source;
  messages: Message[];
  last_event_id: number | null;
  state: "undecided" | "liked" | "disliked";
  likes?: number;
  dislikes?: number;
  superliked: boolean;
  superlikes?: number;
  named_votes?: { name: string; state: "liked" | "disliked"; superliked: boolean }[] | null;
};
export type ReviewState = {
  superlikes_remaining: number;
  cards: Card[];
  undo_event_id: number | null;
  volume: { day: string; source: Source; count: number }[] | null;
  coverage: { total: number; others_reviewed: number; you_reviewed: number } | null;
};
