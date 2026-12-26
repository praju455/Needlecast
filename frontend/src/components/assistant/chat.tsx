"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { sendChat, type ChatItem, type ChatReply } from "@/lib/api";
import { analystId, useAssistant } from "@/lib/assistant";

type Turn = { question: string; reply: ChatReply };

const toolLabels: Record<string, string> = {
  get_transaction: "looked up a transaction",
  list_transactions: "searched the open transactions",
  find_similar: "compared similar transactions",
  rescore_what_if: "re-scored with the model",
};
const singleQuestions = ["Why did the models decide this?", "Did the QSVM change the result?", "What if the Amount were 20?"];
const batchQuestions = ["What should I review first, and why?", "Which decisions did the QSVM change?", "Which cleared ones deserve a second look?"];

/** Some models write Markdown bold, which this plain-text view would show as asterisks. */
export const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1");

export function AnalystChat({ items, focus }: { items: ChatItem[]; focus?: string }) {
  const { data: status, error: offline } = useAssistant();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState("");
  const [error, setError] = useState("");
  const canTest = items.some((item) => item.ref === focus && item.transaction);
  const suggestions = focus ? singleQuestions.filter((_, index) => index < 2 || canTest) : batchQuestions;

  async function ask(question: string) {
    setAsking(question);
    setError("");
    try {
      const history = turns.slice(-6).flatMap((turn) => [
        { role: "user" as const, content: turn.question },
        { role: "assistant" as const, content: turn.reply.reply.slice(0, 4000) },
      ]);
      const reply = await sendChat({
        messages: [...history, { role: "user", content: question }],
        items,
        focus,
        analyst_id: status?.memory ? analystId() : undefined,
      });
      setTurns((previous) => [...previous, { question, reply }]);
      setDraft("");
    } catch (failure) {
      setDraft(question);
      setError(failure instanceof Error ? failure.message : "The assistant could not answer.");
    } finally {
      setAsking("");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.trim()) void ask(draft.trim());
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Ask the assistant</CardTitle>
          <CardDescription className="mt-1">
            {focus ? `Ask about ${focus}.` : `Ask about these ${items.length} transactions.`} It can&apos;t change scores or close cases.
          </CardDescription>
        </div>
      </CardHeader>
      {!status?.model ? (
        <p className="muted m-0 text-sm">
          {offline ? "Chat needs the scoring API, which is offline." : status ? "Chat needs a language model. Set LLM_MODEL on the server to turn it on." : "Checking the assistant…"}
        </p>
      ) : (
        <div className="grid gap-4">
          <div role="log" aria-label="Conversation" className="grid gap-4">
            {turns.map((turn, index) => <Exchange key={index} turn={turn} />)}
            {asking && (
              <div className="grid gap-2">
                <Question text={asking} />
                <p role="status" className="muted m-0 text-sm">Thinking…</p>
              </div>
            )}
          </div>
          {!turns.length && !asking && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((text) => <Button key={text} size="sm" variant="secondary" onClick={() => void ask(text)}>{text}</Button>)}
            </div>
          )}
          <form onSubmit={submit} className="space-y-3">
            <label>
              Your question
              <textarea
                rows={2}
                maxLength={1000}
                value={draft}
                disabled={Boolean(asking)}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
            </label>
            <Button type="submit" size="sm" disabled={!draft.trim() || Boolean(asking)}>Ask</Button>
          </form>
          {error && <p role="alert" className="m-0 text-sm font-medium text-danger">{error}</p>}
          <p className="muted m-0 text-xs">
            Scores and analyst notes are sent to {status.model}{status.backup ? `, or to ${status.backup} if it fails` : ""}. V1–V28 values are not sent to it. AI can make mistakes, so check answers against the scoring trace.
          </p>
        </div>
      )}
    </Card>
  );
}

function Question({ text }: { text: string }) {
  return <p className="m-0 justify-self-end w-fit max-w-[85%] whitespace-pre-wrap border border-rule bg-wash px-3 py-2 text-sm">{text}</p>;
}

function Exchange({ turn: { question, reply } }: { turn: Turn }) {
  const actions = reply.tools_used.map((name) => toolLabels[name] ?? name);
  return (
    <div className="grid gap-2">
      <Question text={question} />
      <div className="max-w-[95%] border border-rule bg-elevated px-3 py-2">
        <p className="m-0 whitespace-pre-wrap text-sm">{plain(reply.reply)}</p>
        {actions.length > 0 && <p className="muted mt-2 mb-0 text-xs">The assistant {actions.join(", ")}.</p>}
      </div>
      {reply.unverified_numbers.length > 0 && (
        <p className="m-0 text-xs font-medium text-warn">These figures did not match the model data: {reply.unverified_numbers.join(", ")}.</p>
      )}
      {reply.notes_used.length > 0 && (
        <details className="text-xs text-muted">
          <summary className="cursor-pointer">Saved notes given to the assistant ({reply.notes_used.length})</summary>
          <ul className="mt-1 mb-0 pl-5">{reply.notes_used.map((note) => <li key={note.id}>{note.text}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
