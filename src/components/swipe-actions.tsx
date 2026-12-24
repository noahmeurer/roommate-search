import { Heart, Star, X } from "lucide-react";

const actions = [
  { action: "dislike", label: "Dislike", Icon: X },
  { action: "superlike", label: "Superlike", Icon: Star },
  { action: "like", label: "Like", Icon: Heart },
] as const;

export function SwipeActions({ disabled, remaining, onDecision }: {
  disabled: boolean;
  remaining: number | null;
  onDecision?: (action: typeof actions[number]["action"]) => void;
}) {
  return <div className="swipe-actions" aria-label="Review This Applicant">
    {actions.map(({ action, label, Icon }) => action === "superlike" ? <div key={action} className="superlike-slot">
      <button type="button" className="vote-button superlike" aria-label="Superlike" aria-describedby={remaining == null ? undefined : "superlikes-left"}
        disabled={disabled || !remaining} onClick={onDecision && (() => onDecision(action))}>
        <Icon fill="currentColor" aria-hidden="true" />
        {remaining != null && <span className="star-allowance" id="superlikes-left">{remaining}<span className="screen-reader-only"> Superlikes remaining</span></span>}
      </button>
    </div> : <button key={action} type="button"
      className={`vote-button ${action}`} disabled={disabled} onClick={onDecision && (() => onDecision(action))}>
      <Icon /> {label}
    </button>)}
  </div>;
}
