-- SF-10: stack-fit tags. `skills` is compact JSON {r, o, n, y} (FitSkills in @tlda/shared), `skills_version` the
-- SKILLS_VERSION it was extracted with. Neither is indexed, so tagging a posting writes exactly one row.
-- skills_version 0 means "title, location or pay changed since": tag again. NULL means never tagged.
-- 0001-0005 are never edited.
ALTER TABLE postings ADD COLUMN skills TEXT;
ALTER TABLE postings ADD COLUMN skills_version INTEGER;
