import type { ApplicationStatus } from "@tlda/shared";
import { useState, type ReactNode } from "react";
import {
  ApplyToast,
  Button,
  Card,
  Chip,
  CompanyStatsCard,
  DECODE_STEP_LABELS,
  FlagsCard,
  FollowUpCard,
  FollowUpStack,
  GhostRiskCard,
  Header,
  HowWeCheckSheet,
  IconButton,
  PlanBadge,
  Pill,
  RequirementsCard,
  SalaryCard,
  ScoreCard,
  ScoreRing,
  ShadowMount,
  Skeleton,
  StatusMenu,
  StepList,
  UpsellCard,
  UsageMeter,
  Wordmark,
  type Step,
} from "..";
import { CopyIcon } from "../icons";
import * as fx from "./fixtures";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mb-8">
      <h2
        id={`${id}-h`}
        className="mb-4 border-b border-rule-strong pb-2 font-display text-lg font-bold"
      >
        {title}
      </h2>
      <div className="flex flex-wrap items-start gap-6">{children}</div>
    </section>
  );
}

function Variant({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className="m-0 w-panel max-w-full">
      <figcaption className="mb-2 font-mono text-xs uppercase text-graphite">{label}</figcaption>
      {children}
    </figure>
  );
}

const steps = (active: number): Step[] =>
  DECODE_STEP_LABELS.map((label, i) => ({
    label,
    state: i < active ? "done" : i === active ? "active" : "pending",
  }));

function StatusDemo({ initial, appliedAt }: { initial: ApplicationStatus; appliedAt?: string }) {
  const [s, setS] = useState(initial);
  return <StatusMenu status={s} updatedAt={appliedAt} onChange={setS} />;
}

function ToastDemo({ firstTime, phase }: { firstTime?: boolean; phase?: "ask" | "saved" }) {
  const [shown, setShown] = useState(true);
  if (!shown)
    return (
      <Button variant="secondary" onClick={() => setShown(true)}>
        Show again
      </Button>
    );
  return (
    <ShadowMount>
      <ApplyToast
        company="Acme"
        firstTime={firstTime}
        initialPhase={phase}
        autoDismissMs={60_000}
        onYes={() => undefined}
        onDismiss={() => setShown(false)}
      />
    </ShadowMount>
  );
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <GhostRiskCard ghost={fx.GHOST_HIGH} company="Contoso" onHowWeCheck={() => setOpen(true)} />
      {open ? <HowWeCheckSheet onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

const noop = () => undefined;

export function Gallery() {
  return (
    <main className="mx-auto max-w-full p-6">
      <h1 className="mb-2 font-display text-3xl font-bold">tl;da UI gallery</h1>
      <p className="mb-8 font-ui text-sm text-graphite">
        Dev only. Every component in every state, with sample data from the shared schemas.
      </p>

      <Section id="brand" title="Wordmark, Header, PlanBadge">
        <Variant label="Wordmark">
          <Wordmark />
        </Variant>
        <Variant label="PlanBadge free / pass">
          <div className="flex gap-3">
            <PlanBadge plan="free" />
            <PlanBadge plan="pass" daysLeft={41} />
          </div>
        </Variant>
        <Variant label="Header brand">
          <Header variant="brand" plan={{ plan: "free" }} onHistory={noop} onSettings={noop} />
        </Variant>
        <Variant label="Header brand (Pass)">
          <Header
            variant="brand"
            plan={{ plan: "pass", daysLeft: 41 }}
            onHistory={noop}
            onSettings={noop}
          />
        </Variant>
        <Variant label="Header cancel (decoding)">
          <Header variant="cancel" onCancel={noop} />
        </Variant>
        <Variant label="Header back + action">
          <Header
            variant="back"
            title="Senior Backend Engineer · Acme"
            backLabel="Back to job"
            onBack={noop}
            action={
              <IconButton aria-label="Copy summary" onClick={noop}>
                <CopyIcon width={20} height={20} />
              </IconButton>
            }
          />
        </Variant>
      </Section>

      <Section id="buttons" title="Button">
        <Variant label="variants (default 44)">
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="highlight">Highlight</Button>
            <Button variant="ghost">Ghost</Button>
          </div>
        </Variant>
        <Variant label="sizes, loading, disabled">
          <div className="flex flex-col gap-3">
            <Button size="lg">Large</Button>
            <Button size="hero">Decode this job</Button>
            <Button loading>Signing in</Button>
            <Button disabled>Disabled</Button>
          </div>
        </Variant>
      </Section>

      <Section id="usage" title="UsageMeter">
        <Variant label="free, 1 of 5">
          <UsageMeter used={1} limit={5} onGetPass={noop} />
        </Variant>
        <Variant label="pass caption">
          <UsageMeter used={12} limit={40} caption="Pass · 41 days left" />
        </Variant>
      </Section>

      <Section id="scorecard" title="ScoreCard (results card 1)">
        <Variant label="with resume + status chip">
          <ScoreCard match={fx.MATCH} status={<StatusDemo initial="saved" />} />
        </Variant>
        <Variant label="no resume">
          <ScoreCard match={null} onAddResume={noop} />
        </Variant>
      </Section>

      <Section id="score" title="ScoreRing">
        <Variant label="120 · 74">
          <ScoreRing score={74} size={120} />
        </Variant>
        <Variant label="96 · 74">
          <ScoreRing score={74} size={96} />
        </Variant>
        <Variant label="64 · 74 (verdict strip)">
          <ScoreRing score={74} size={64} />
        </Variant>
        <Variant label="64 · no resume">
          <ScoreRing score={null} size={64} placeholder="—" />
        </Variant>
        <Variant label="below 50 (graphite)">
          <ScoreRing score={38} />
        </Variant>
        <Variant label="placeholder">
          <ScoreRing score={null} />
        </Variant>
      </Section>

      <Section id="requirements" title="RequirementsCard / RequirementRow">
        <Variant label="with resume">
          <RequirementsCard requirements={fx.REQUIREMENTS} matches={fx.MATCHES} />
        </Variant>
        <Variant label="no resume">
          <RequirementsCard requirements={fx.REQUIREMENTS} />
        </Variant>
      </Section>

      <Section id="flags" title="FlagsCard / FlagChip">
        <Variant label="warn, high, positive, info">
          <FlagsCard flags={fx.FLAGS} />
        </Variant>
        <Variant label="none">
          <FlagsCard flags={[]} />
        </Variant>
      </Section>

      <Section id="salary" title="SalaryCard">
        <Variant label="listed">
          <SalaryCard salary={fx.SALARY_LISTED} />
        </Variant>
        <Variant label="inferred">
          <SalaryCard salary={fx.SALARY_INFERRED} />
        </Variant>
        <Variant label="unknown [X]">
          <SalaryCard salary={fx.SALARY_UNKNOWN} />
        </Variant>
      </Section>

      <Section id="upsell" title="UpsellCard">
        <Variant label="with gap">
          <UpsellCard gap="Kubernetes" onAction={noop} />
        </Variant>
        <Variant label="no gap">
          <UpsellCard onAction={noop} />
        </Variant>
      </Section>

      <Section id="ghost" title="GhostRiskCard">
        <Variant label="low (careers: live)">
          <GhostRiskCard ghost={fx.GHOST_LOW} company="Acme" onHowWeCheck={noop} />
        </Variant>
        <Variant label="medium">
          <GhostRiskCard ghost={fx.GHOST_MEDIUM} company="Acme" onHowWeCheck={noop} />
        </Variant>
        <Variant label="high (careers: not listed), capped at 4 rows">
          <SheetDemo />
        </Variant>
        <Variant label="high (closed on board)">
          <GhostRiskCard ghost={fx.GHOST_CLOSED} company="Acme" onHowWeCheck={noop} />
        </Variant>
        <Variant label="not enough info">
          <GhostRiskCard ghost={fx.GHOST_UNKNOWN} company="Acme" onHowWeCheck={noop} />
        </Variant>
        <Variant label="careers check pending">
          <GhostRiskCard ghost={fx.GHOST_PENDING} company="Fabrikam" onHowWeCheck={noop} />
        </Variant>
      </Section>

      <Section id="stats" title="CompanyStatsCard">
        <Variant label="numbers">
          <CompanyStatsCard stats={fx.STATS_NUMBERS} company="Acme" />
        </Variant>
        <Variant label="below threshold">
          <CompanyStatsCard stats={fx.STATS_BELOW} company="Tailspin" />
        </Variant>
        <Variant label="locked (give to get)">
          <CompanyStatsCard
            stats={fx.STATS_LOCKED}
            company="Acme"
            onHowItWorks={noop}
            onGetPass={noop}
          />
        </Variant>
      </Section>

      <Section id="status" title="StatusMenu">
        {(
          [
            "saved",
            "applied",
            "interviewing",
            "offer",
            "rejected",
            "no_response",
            "withdrawn",
          ] as const
        ).map((s) => (
          <Variant key={s} label={s}>
            <StatusDemo
              initial={s}
              appliedAt={s === "applied" ? "2026-12-04T12:00:00Z" : undefined}
            />
          </Variant>
        ))}
      </Section>

      <Section id="toast" title="ApplyToast (inside a Shadow root)">
        <Variant label="ask">
          <ToastDemo />
        </Variant>
        <Variant label="saved">
          <ToastDemo phase="saved" />
        </Variant>
        <Variant label="saved, first time">
          <ToastDemo phase="saved" firstTime />
        </Variant>
      </Section>

      <Section id="followup" title="FollowUpCard">
        <Variant label="single">
          <FollowUpCard followUp={fx.FOLLOW_UPS[0]!} now={fx.NOW} onAnswer={noop} onSnooze={noop} />
        </Variant>
        <Variant label="stack of 3 + 2 more">
          <FollowUpStack
            followUps={fx.FOLLOW_UPS}
            now={fx.NOW}
            onAnswer={noop}
            onSnooze={noop}
            onOpenTracker={noop}
          />
        </Variant>
      </Section>

      <Section id="skeleton" title="Skeleton">
        <Variant label="3 lines">
          <Card>
            <Skeleton />
          </Card>
        </Variant>
      </Section>

      <Section id="steps" title="StepList">
        <Variant label="done, active, pending">
          <Card>
            <StepList steps={steps(2)} />
          </Card>
        </Variant>
      </Section>

      <Section id="pill" title="Pill (content script)">
        <Variant label="Decode pill / Decoded">
          <div className="flex items-center gap-3">
            <Pill onClick={noop} />
            <Pill onClick={noop} label="Decoded" />
            <Chip tone="graphite">hidden while decoding</Chip>
          </div>
        </Variant>
      </Section>
    </main>
  );
}
