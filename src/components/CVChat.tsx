"use client";

import { useEffect, useRef } from "react";
import { FileText, Github, LoaderCircle, Send, Square } from "lucide-react";
import type { CVChatSession } from "@/features/ai/useCVChat";

export default function CVChat({
  chat,
  visible,
  documentTitle,
  jobIncluded,
  evidenceLabel,
  hosted,
  onEvidence,
  onReview,
}: {
  chat: CVChatSession;
  visible: boolean;
  documentTitle: string;
  jobIncluded: boolean;
  evidenceLabel: string;
  hosted: boolean;
  onEvidence: () => void;
  onReview: () => void;
}) {
  const {
    messages,
    input,
    setInput,
    sending,
    requestError,
    review,
    scope,
    send,
    stop,
    clearConversation,
  } = chat;
  const conversation = useRef<HTMLDivElement>(null);
  const pending = review
    ? review.draft.edits.length + review.draft.projects.length
    : 0;
  useEffect(() => {
    if (visible)
      conversation.current?.scrollTo({
        top: conversation.current.scrollHeight,
        behavior: "instant",
      });
  }, [visible, messages, sending]);

  return (
    <section
      className="cv-chat ai-chat-workflow"
      aria-label="Chat with your CV assistant"
    >
      <header className="ai-block-header">
        <h2>Chat</h2>
        {messages.length > 0 && (
          <button
            className="subtle-button"
            disabled={!!sending}
            onClick={clearConversation}
          >
            New chat
          </button>
        )}
      </header>
      <div
        ref={conversation}
        className="cv-chat-messages"
        role="log"
        aria-label="CV conversation"
        aria-live="polite"
      >
        {!messages.length && !sending && (
          <div className="ai-chat-empty">
            <h3>What would you like to improve?</h3>
            <p>
              Ask for feedback on a section, refine your wording, or discuss how
              your experience fits a target role.
            </p>
          </div>
        )}
        {messages.map((message, index) => (
          <div className={`cv-chat-message ${message.role}`} key={index}>
            <small>{message.role === "user" ? "You" : "CV assistant"}</small>
            <p>{message.content}</p>
          </div>
        ))}
        {sending && (
          <>
            <div className="cv-chat-message user">
              <small>You</small>
              <p>{sending}</p>
            </div>
            <p className="cv-chat-working" role="status">
              <LoaderCircle size={15} className="spin" /> Preparing your
              response…
            </p>
          </>
        )}
      </div>
      {(scope || pending > 0) && (
        <div className="ai-chat-links">
          {scope && (
            <button className="text-button" onClick={onEvidence}>
              {scope}
            </button>
          )}
          {pending > 0 && (
            <button className="subtle-button" onClick={onReview}>
              Review {pending} {pending === 1 ? "suggestion" : "suggestions"}
            </button>
          )}
        </div>
      )}
      {requestError && (
        <div className="alert error" role="alert">
          {requestError}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="control-label" htmlFor="cv-chat-message">
          Message your CV assistant
        </label>
        <textarea
          id="cv-chat-message"
          placeholder="Ask about your resume…"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={3}
          maxLength={12000}
          disabled={!!sending}
        />
        {hosted && (
          <p className="help-text">
            Your configured provider receives resume content with contact fields
            excluded.
          </p>
        )}
        <div className="cv-chat-actions">
          <div className="ai-chat-context">
            <span>
              <FileText size={14} /> {documentTitle}
              {jobIncluded && " · target role"}
            </span>
            <button type="button" className="text-button" onClick={onEvidence}>
              <Github size={14} /> GitHub evidence{" "}
              {evidenceLabel === "Off" ? "off" : `· ${evidenceLabel}`}
            </button>
          </div>
          {sending ? (
            <button
              type="button"
              className="subtle-button"
              onClick={(event) => {
                event.preventDefault();
                stop();
              }}
            >
              <Square size={13} /> Stop
            </button>
          ) : (
            <button
              type="submit"
              className="primary-button"
              disabled={!input.trim()}
            >
              <Send size={14} /> Send message
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
