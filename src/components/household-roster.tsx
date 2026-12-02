"use client";

import { Heart, Pencil, Trash2, X } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { updateMember } from "@/app/actions";

type Person = { id: string; display_name: string; role: string; likes: number; dislikes: number };

export function HouseholdRoster({ members, editable = false }: { members: Person[]; editable?: boolean }) {
  const [selection, setSelection] = useState<{ person: Person; operation: "rename" | "remove" } | null>(null);
  return <>
    <div className={editable ? "roster-row roster-head editable" : "roster-row roster-head"} aria-hidden="true">
      <span /><span />
      <span className="roster-count"><Heart size={17} /></span>
      <span className="roster-count"><X size={17} /></span>
      {editable && <span />}
    </div>
    <ul>{members.map((person) => <li className={editable ? "roster-row editable" : "roster-row"} key={person.id}>
      <span className="roster-name">{person.display_name}</span>
      <span className="roster-role">{person.role === "organizer" ? "Organizer" : "Roommate"}</span>
      <span className="roster-count" aria-label={`${person.likes} likes`}>{person.likes}</span>
      <span className="roster-count" aria-label={`${person.dislikes} dislikes`}>{person.dislikes}</span>
      {editable && <span className="roster-actions">
        <button className="roster-icon" aria-label={`Edit ${person.display_name}`} onClick={() => setSelection({ person, operation: "rename" })}><Pencil size={18} /></button>
        <button className="roster-icon" aria-label={`Remove ${person.display_name}`} disabled={person.role === "organizer"} onClick={() => setSelection({ person, operation: "remove" })}><Trash2 size={18} /></button>
      </span>}
    </li>)}</ul>
    {editable && selection && <MemberDialog key={selection.person.id + selection.operation} {...selection} close={() => setSelection(null)} />}
  </>;
}

function MemberDialog({ person, operation, close }: { person: Person; operation: "rename" | "remove"; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous: { error?: string; done?: boolean }, form: FormData) => {
    const result = await updateMember(previous, form);
    return { error: result.error, done: !result.error };
  }, { error: undefined as string | undefined, done: false });
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (state.done) { close(); router.refresh(); } }, [state.done, close, router]);
  return <dialog ref={dialog} className="member-dialog" onClose={close} aria-labelledby="member-dialog-title">
    <h2 id="member-dialog-title">{operation === "rename" ? "Edit Display Name" : "Remove Household Member"}</h2>
    <form action={action} className="stack-form">
      <input type="hidden" name="member" value={person.id} /><input type="hidden" name="operation" value={operation} />
      {operation === "rename" ? <label>Display Name<input name="name" defaultValue={person.display_name} maxLength={120} required autoFocus /></label> : <p>Are you sure you want to remove {person.display_name} from your household? This action cannot be undone.</p>}
      {state.error && <p role="alert" className="form-error">{state.error}</p>}
      <div className="dialog-actions"><button type="button" className="outline" autoFocus={operation === "remove"} onClick={() => dialog.current?.close()}>Cancel</button><button className={operation === "remove" ? "destructive" : "solid"} disabled={pending}>{operation === "rename" ? "Save" : "Remove Member"}</button></div>
    </form>
  </dialog>;
}
