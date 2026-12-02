import { Heart, SkipForward, X } from "lucide-react";

const actions = [
  { action: "dislike", label: "Dislike", Icon: X },
  { action: "skip", label: "Skip", Icon: SkipForward },
  { action: "like", label: "Like", Icon: Heart },
] as const;

export function SwipeActions({ disabled, onDecision }: {
  disabled: boolean;
  onDecision?: (action: typeof actions[number]["action"]) => void;
}) {
  return <div className="swipe-actions" aria-label="Review This Applicant">
    {actions.map(({ action, label, Icon }) => <button key={action} type="button"
      className={`vote-button ${action}`} disabled={disabled} onClick={onDecision && (() => onDecision(action))}>
      <Icon /> {label}
    </button>)}
  </div>;
}
