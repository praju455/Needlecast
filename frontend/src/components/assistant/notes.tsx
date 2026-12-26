"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteNote, findNotes, saveNote } from "@/lib/api";
import { analystId, useAssistant } from "@/lib/assistant";

const text = (failure: unknown) => (failure instanceof Error ? failure.message : "Try again.");

/** Notes saved in Mem0. Shown only when the server has memory configured. */
export function SavedNotes() {
  const { data: status } = useAssistant();
  const id = status?.memory ? analystId() : undefined;
  const notes = useSWR(id ? ["analyst-notes", id] : null, () => findNotes(id!), { shouldRetryOnError: false });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!id) return null;

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await notes.mutate();
      return true;
    } catch (failure) {
      setError(text(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await change(() => saveNote(id!, draft.trim()))) setDraft("");
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>What the assistant remembers</CardTitle>
          <CardDescription className="mt-1">Notes and preferences it can use in later chats. They never affect scores or flags.</CardDescription>
        </div>
      </CardHeader>
      <form onSubmit={submit} className="space-y-3">
        <label>
          Add a note or preference
          <textarea rows={2} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Keep answers short and explain the QSVM first." />
        </label>
        <Button type="submit" size="sm" variant="secondary" disabled={busy || !draft.trim()}>Save note</Button>
      </form>
      {(error || notes.error) && <p role="alert" className="mb-0 text-sm font-medium text-danger">{error || text(notes.error)}</p>}
      {notes.data && (notes.data.length ? (
        <ul className="mt-4 mb-0 list-none space-y-2 p-0">
          {notes.data.map((note) => (
            <li key={note.id} className="flex items-start justify-between gap-3 border border-rule p-3 text-sm">
              <span className="min-w-0 break-words">{note.text}</span>
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`Delete note: ${note.text.slice(0, 40)}`} onClick={() => void change(() => deleteNote(id, note.id))}>Delete</Button>
            </li>
          ))}
        </ul>
      ) : <p className="muted mb-0 text-sm">Nothing saved yet.</p>)}
      <p className="muted mt-3 mb-0 text-xs">Stored with Mem0 under a random ID kept in this browser. Do not save cardholder details.</p>
    </Card>
  );
}
