# Labelling guide: which skills does a posting ask for?

For the labellers of the tl;da stack-fit accuracy set (spec R11). Read this guide and the posting
files. Nothing else: not the extraction code, not any tagger output, not the other labeller's labels.

## What you label

For each posting, list the skills from the vocabulary that the posting asks of the candidate, each in
one class, plus the years of experience asked.

**Vocabulary.** Only skills on the vocabulary count. Use its slugs and labels as listed in spec R1
(`docs/planning/04-spec.md`, "Skill vocabulary"). The slug list is added here once SF-02 lands. A skill
that is not on the list (say, a niche tool) is not labelled, even if the posting stresses it.

**Spelling does not matter, meaning does.** "Postgres", "PostgreSQL" and "psql" are one skill. A word
that only looks like a skill is not one: "go to market", "the R&D team", "Spring release", "express
shipping", "rest of the team" and "a C-level audience" are plain English.

## The four classes

1. **required.** The posting says the candidate must have it: under a heading such as "Requirements",
   "What you bring", "Minimum qualifications", "You have"; or in wording such as "must", "required",
   "X+ years of". A skill in the job title is required.
2. **one-of.** A group where any one is enough: "Java, Python or C#", "experience with a language such
   as Go, Rust or C++", "AWS, Azure, or GCP". Record the group as one set of slugs. If the sentence
   makes the group optional (under nice-to-have), it is nice-to-have instead.
3. **nice-to-have.** Under headings such as "Nice to have", "Bonus", "Preferred", "Plus", "Extra
   credit", or in wording such as "a plus", "is a bonus", "ideally", "familiarity with".
4. **company-blurb.** What the company uses, not what you must know: "our stack is...", "we are built on
   ...", "we run on ...", an about-us or tech-culture paragraph. **Do not label these skills at all.**
   They are not required, one-of or nice-to-have. A skill that also appears in a requirement is labelled
   from the requirement.

Rules for the edge cases:

- **Negation.** "No Java experience needed" and "you won't need to know Kubernetes" mean the skill is not
  asked. Do not label it.
- **Responsibilities versus requirements.** "You will build services in Go" under "What you'll do" and
  nothing in the requirements: label it required, because the role is doing that work. Mark it
  nice-to-have only if the posting says so.
- **Mixed heading.** If a requirements list contains one line that says "(nice to have)", that line is
  nice-to-have and the rest stays required.
- **Same skill in two classes.** The strongest class wins: required over one-of over nice-to-have.
- **Related skills.** ".NET" covers ASP.NET and C# is separate (a posting asking for ".NET" does not
  also ask for C#, unless it says so).
- Label what the text says. Do not infer a skill from the job title's seniority or the company's industry.

## Years

Record the **lowest** number of years of experience the posting asks of the candidate overall or for its
main skill, as one integer ("3-5 years" is 3, "5+ years" is 5, "at least 7 years" is 7). Record `none`
if no years are asked. Ignore years of the company's history ("founded 12 years ago"), degrees, and
years tied only to a nice-to-have skill. If several different numbers are asked for different skills,
record the smallest.

## What to produce

One record per posting, in a file you are told to write:

```json
{
  "id": 123,
  "required": ["slug", "slug"],
  "one_of": [["slug", "slug", "slug"]],
  "nice": ["slug"],
  "years": 5
}
```

Use `"years": null` when none is asked. Empty lists are fine and common. Do not add a verdict about the
posting, a score, or notes about whether the posting is good.

## Eight invented examples

None of these is text from a real posting. Slugs here are illustrative (lowercase skill names); use the real slugs once listed.

**1. Plain requirements.**
"Requirements: 4+ years writing Python. You have shipped services on AWS."
Labels: required `python`, `aws`. Years: 4.

**2. One-of group.**
"You know at least one of Java, Kotlin or Scala."
Labels: one_of [`java`, `kotlin`, `scala`]. Years: none.

**3. Nice-to-have heading.**
"Requirements: TypeScript and React. Nice to have: GraphQL, Terraform."
Labels: required `typescript`, `react`. Nice `graphql`, `terraform`.

**4. Company blurb.**
"About us: our stack is Go, Kafka and PostgreSQL on Kubernetes. We are hiring a product designer who
will work with engineers."
Labels: none. The skills are the company's stack, not asked of the candidate.

**5. Negation.**
"You will work on our C# services. No Java experience is needed."
Labels: required `csharp`. `java` is not asked.

**6. Ambiguous words.**
"Join us for a go-to-market push; the rest of the team is in R&D. You are strong at SQL."
Labels: required `sql`. "go", "rest" and "R" are not the languages here.

**7. Title carries the skill.**
Title "Senior Rust Engineer". The body only lists "systems programming" and "five years of experience".
Labels: required `rust`. Years: 5.

**8. Mixed list and years.**
"Required: 3+ years of experience. Docker, Kubernetes. Preferred: 6+ years with Spark (a plus)."
Labels: required `docker`, `kubernetes`. Nice `spark`. Years: 3 (the 6 belongs only to a nice-to-have).
