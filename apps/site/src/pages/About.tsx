import { SKILLS } from "../sharedValues";
import { PageHead, Section } from "../components/ui";
import { COMPANY_LIST, SUGGEST_COMPANY } from "../links";
import { useTitle } from "../nav";

export default function About() {
  useTitle("Method · tl;da");
  return (
    <>
      <PageHead
        title="How this works"
        sub="What we collect, how we count, and what the colors mean."
      />

      <Section id="source-h" title="Where the data comes from">
        <ol className="steps">
          <li className="step">
            <h3>Companies post jobs</h3>
            <p>
              They use Greenhouse, Lever or Ashby. Those boards have public feeds. The companies we
              follow are listed in{" "}
              <a className="link" href={COMPANY_LIST} rel="noopener noreferrer">
                data/companies.json
              </a>
              .
            </p>
          </li>
          <li className="step">
            <h3>We check each board daily</h3>
            <p>We read each one about once a day and note what changed.</p>
          </li>
          <li className="step">
            <h3>We keep facts, not text</h3>
            <p>
              We keep dates, titles, locations and posted pay. We don't keep descriptions, and we
              don't track people.
            </p>
          </li>
        </ol>
      </Section>

      <Section id="count-h" title="How we count" tight>
        <dl className="terms">
          <div className="term">
            <dt>Time open</dt>
            <dd>
              Days since we first saw the posting. If it was already up when we started tracking the
              company, we use the date the board gives. Those postings are marked "Already open when
              tracking began". Some boards keep a posting up for years, and the board's own date
              shows that.
            </dd>
          </div>
          <div className="term">
            <dt>Closed</dt>
            <dd>Missing from two checks in a row. A failed check never closes anything.</dd>
          </div>
          <div className="term">
            <dt>Reposted</dt>
            <dd>
              A new posting with the same title and location as one that went away within the last
              90 days. We link the two. We can't know why a company reposts.
            </dd>
          </div>
          <div className="term">
            <dt>Edited</dt>
            <dd>
              The title, department, location, employment type or pay changed. We keep the name of
              the field that changed, not the full text.
            </dd>
          </div>
          <div className="term wide">
            <dt>Posted pay</dt>
            <dd>The range as written, as a yearly figure.</dd>
            <dd>
              <ul>
                <li>
                  We use the pay field when a board gives one. Otherwise we read a range from the
                  text with fixed rules, not a model.
                </li>
                <li>
                  Only US-format amounts are read. Hourly or monthly pay is converted to a year.
                </li>
                <li>
                  On Greenhouse, pay is looked up one posting at a time, so a new posting can say
                  "not checked yet".
                </li>
                <li>
                  Percentages count only the postings checked. "Doesn't list pay" means the postings
                  were checked and none listed a range.
                </li>
                <li>Pay by role needs 3 listed ranges at a company, and market figures need 5.</li>
                <li>A range written any other way, such as weekly pay, is missed.</li>
              </ul>
            </dd>
          </div>
          <div className="term wide">
            <dt>Market trend</dt>
            <dd>
              Open postings over time, worked back from today by the postings we saw open and close.
              A company's first check is left out, so adding companies does not look like hiring.
            </dd>
          </div>
        </dl>
      </Section>

      <Section id="colors-h" title="Colors" note="Used only for these." tight>
        <dl className="key">
          <div>
            <dt>
              <span className="age a1">6 days</span>
            </dt>
            <dd>Open under a month</dd>
          </div>
          <div>
            <dt>
              <span className="age a2">44 days</span>
            </dt>
            <dd>Open 1 to 3 months</dd>
          </div>
          <div>
            <dt>
              <span className="age a3">201 days</span>
            </dt>
            <dd>Open 3 to 12 months</dd>
          </div>
          <div>
            <dt>
              <span className="age a4">412 days</span>
            </dt>
            <dd>Open over a year</dd>
          </div>
          <div>
            <dt>
              <span className="tag re">reposted 2×</span>
            </dt>
            <dd>Came back after being taken down</dd>
          </div>
          <div>
            <dt>
              <span className="tag pay">$190–240K</span>
            </dt>
            <dd>Lists a pay range</dd>
          </div>
          <div>
            <dt>
              <span className="up mono">▲ opened</span> <span className="down mono">▼ closed</span>
            </dt>
            <dd>Postings that appeared or came down</dd>
          </div>
        </dl>
      </Section>

      <Section id="fit-h" title="Stack fit" note="Find postings by the skills you have." tight>
        <dl className="terms">
          <div className="term">
            <dt>How skills are found</dt>
            <dd>
              Fixed rules read the posting text. No AI is used in the product. The list has{" "}
              {SKILLS.length} skills. We read each description to find them, and we never store a
              description.
            </dd>
          </div>
          <div className="term">
            <dt>What results show</dt>
            <dd>
              <ul>
                <li>"Also asks for": skills the posting requires that you did not pick.</li>
                <li>"Nice to have": skills the posting lists as a plus.</li>
                <li>
                  "X or Y": two or more skills the posting lists as options. Any one of them may be
                  enough.
                </li>
                <li>
                  "Also listed": the other options in an "X or Y" list when you have at least one of
                  them.
                </li>
                <li>Years: how many years the posting asks for, where it says so.</li>
                <li>
                  Other facts a posting states: security clearance, US citizens or US persons, visa
                  sponsorship, on-call and a degree. These come from fixed rules too, and have not
                  been scored. No tag means we did not spot one, not that there is none.
                </li>
                <li>A company's own product is not counted as a skill in its own postings.</li>
              </ul>
            </dd>
          </div>
          <div className="term wide">
            <dt>How accurate it is</dt>
            <dd>
              We tested 100 new postings. The rules were tuned on a separate set. The 100 were not
              used for tuning, and the scores were counted once. They cover the 108 skills the list
              had then. We have since grown the list and improved how we spot names in lists, and
              the added skills have not been scored.
            </dd>
            <dd>
              <ul>
                <li>Precision: 94.2% (409 of 434 skills found were in the labels).</li>
                <li>Recall: 96.0% (409 of 426 labelled skills were found).</li>
                <li>
                  Asks for or nice to have: 91.2% put in the right group. We chose this split after
                  seeing the scores on these same postings, so it may be a little high.
                </li>
                <li>Years: 97.0% (65 of 67).</li>
                <li>
                  All three groups (must have, any one of several, nice to have): 74.8%. Most errors
                  mix up "must have" and "any one of several". So a skill in an "X or Y" group may
                  be a must-have, and a skill listed alone may be one option of several.
                </li>
              </ul>
            </dd>
            <dd>
              <p>
                Checked against AI-labelled postings (two labellers and an adjudicator), not
                human-reviewed.
              </p>
            </dd>
          </div>
          <div className="term wide">
            <dt>What is not covered</dt>
            <dd>
              <ul>
                <li>Boards on other job systems. Only Greenhouse, Lever and Ashby are read.</li>
                <li>
                  The largest boards are tagged by a daily job run on a local machine, not by the
                  crawler.
                </li>
                <li>
                  An edit to a description alone is not tagged again until the next tagging run.
                </li>
                <li>The index is updated once a day.</li>
              </ul>
            </dd>
          </div>
        </dl>
      </Section>

      <Section id="left-h" title="What is left out" tight>
        <div className="term prose">
          <ul>
            <li>Boards too large to check within the free hosting limits.</li>
            <li>Pay written in non-US formats.</li>
            <li>Companies that use other applicant systems, or no public board.</li>
            <li>Any posting that was closed before we started watching.</li>
          </ul>
          <p>
            To suggest a company,{" "}
            <a href={SUGGEST_COMPANY} rel="noopener noreferrer">
              open a GitHub issue
            </a>
            .
          </p>
        </div>
      </Section>

      <Section id="not-h" title="What this isn't" tight>
        <div className="band one">
          <p>
            A long time open doesn't mean a job isn't there, and a repost doesn't mean anything is
            wrong. Some roles are always hiring. The index does not judge whether a job is genuine.
            We show what's on the board and leave the reading to you.
          </p>
        </div>
      </Section>
    </>
  );
}
