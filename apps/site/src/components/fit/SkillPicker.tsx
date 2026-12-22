import { useId, useRef, useState } from "react";
import type { SkillSlug } from "@tlda/shared";
import { findSkills, skillLabel } from "../../fit";

/**
 * Search the vocabulary, then add skills with real buttons. A picked skill leaves the matches and joins the
 * chosen list below, whose buttons remove it, so each skill is on screen once. Plain tab order, no custom key handling to get wrong.
 */
export function SkillPicker({
  chosen,
  onToggle,
}: {
  chosen: readonly SkillSlug[];
  onToggle: (slug: SkillSlug) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const matches = findSkills(text, chosen);

  function pick(slug: SkillSlug, byKeyboard: boolean) {
    onToggle(slug);
    // That was the last match: the search has done its job.
    if (matches.length === 1) setText("");
    // The pressed button goes away. Give a keyboard its place back; a tap must not open the phone keyboard.
    if (byKeyboard) input.current?.focus();
  }

  return (
    <div className="fit-picker">
      <label htmlFor={`${id}-q`} className="fit-lab">
        Your skills
      </label>
      <div className="sbox">
        <input
          ref={input}
          id={`${id}-q`}
          type="search"
          autoComplete="off"
          placeholder="Search skills, like C# or Azure"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${id}-help`}
        />
        {text !== "" && (
          <button
            type="button"
            onClick={() => {
              setText("");
              input.current?.focus();
            }}
          >
            Clear
          </button>
        )}
      </div>
      <p id={`${id}-help`} className="sr-only">
        Type to search, then press a skill to add it. Picked skills are listed below, where pressing
        one removes it.
      </p>
      {text.trim() !== "" && (
        <div className="stickers" role="group" aria-label="Matching skills">
          {matches.length === 0 && (
            <p className="font-semibold">
              {findSkills(text).length > 0
                ? "You already picked every match."
                : "No skill matches that."}
            </p>
          )}
          {matches.map((s) => (
            <button
              key={s.slug}
              type="button"
              className="sticker pick"
              aria-label={`Add ${s.label}`}
              onClick={(e) => pick(s.slug as SkillSlug, e.detail === 0)}
            >
              {s.label}
              <span aria-hidden="true">+</span>
            </button>
          ))}
        </div>
      )}
      {chosen.length > 0 && (
        <ul className="stickers tilted" aria-label="Chosen skills">
          {chosen.map((slug) => (
            <li key={slug}>
              <button
                type="button"
                className="sticker"
                aria-label={`Remove ${skillLabel(slug)}`}
                onClick={() => onToggle(slug)}
              >
                {skillLabel(slug)}
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
