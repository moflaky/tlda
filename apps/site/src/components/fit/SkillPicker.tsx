import { useId, useState } from "react";
import type { SkillSlug } from "@tlda/shared";
import { findSkills, skillLabel } from "../../fit";

/**
 * Search the vocabulary, then toggle skills with real buttons. Chosen skills are listed below as
 * buttons that remove them. Plain tab order, no custom key handling to get wrong.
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
  const matches = findSkills(text);
  return (
    <div className="fit-picker">
      <label htmlFor={`${id}-q`} className="fit-lab">
        Your skills
      </label>
      <div className="sbox">
        <input
          id={`${id}-q`}
          type="search"
          autoComplete="off"
          placeholder="Search skills, like C# or Azure"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${id}-help`}
        />
      </div>
      <p id={`${id}-help`} className="sr-only">
        Type to search, then press a skill to add or remove it.
      </p>
      {text.trim() !== "" && (
        <div className="stickers" role="group" aria-label="Matching skills">
          {matches.length === 0 && <p className="font-semibold">No skill matches that.</p>}
          {matches.map((s) => {
            const on = chosen.includes(s.slug as SkillSlug);
            return (
              <button
                key={s.slug}
                type="button"
                className="sticker pick"
                aria-pressed={on}
                onClick={() => onToggle(s.slug as SkillSlug)}
              >
                {s.label}
                <span aria-hidden="true">{on ? "✓" : "+"}</span>
              </button>
            );
          })}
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
