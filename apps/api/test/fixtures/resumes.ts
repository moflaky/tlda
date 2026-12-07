import type { ResumeFixture } from "./types";

/** All people, employers and schools below are fictional. */

export const RESUME_BACKEND: ResumeFixture = {
  id: "resume-backend",
  label: "Senior backend (8 yrs)",
  text: `Dana Okonkwo-Reyes
Senior Backend Engineer · Austin, TX · dana.okonkwo@example.invalid

SUMMARY
Backend engineer with 8 years building payment and logistics services in C# and Go. Comfortable owning a service from design through on-call.

EXPERIENCE
Senior Software Engineer, Brightwell Freight Systems (2021 - present)
- Led a 4-person team rebuilding the shipment-tracking API in Go; p99 latency dropped from 900 ms to 180 ms.
- Designed an event-driven pipeline on Kafka and RabbitMQ that processes 40M events/day with exactly-once handling for billing events.
- Introduced contract tests and a blue/green deploy process on AWS (ECS, Terraform); deploy failures fell by 60%.
- Mentored 3 engineers; ran the quarterly incident review.

Software Engineer, Lumen Ledger (2018 - 2021)
- Built C# (.NET 6) microservices for invoicing, backed by PostgreSQL and Redis.
- Migrated a nightly batch reconciliation job to a queue-based design using Azure Service Bus.
- Wrote the team's first observability setup (Prometheus, Grafana, OpenTelemetry).

Junior Developer, Cedar Hollow Software (2016 - 2018)
- Maintained REST APIs in C# and wrote SQL reports for finance users.

SKILLS
C#, Go, SQL (PostgreSQL, SQL Server), Kafka, RabbitMQ, Redis, Docker, Kubernetes basics, Terraform, AWS, OpenTelemetry, gRPC

EDUCATION
B.S. Computer Science, Northern Plains State University, 2016
`,
};

export const RESUME_FRONTEND: ResumeFixture = {
  id: "resume-frontend",
  label: "Junior frontend (2 yrs)",
  text: `Marcus Lindqvist-Abara
Frontend Developer · Columbus, OH · marcus.abara@example.invalid

SUMMARY
Frontend developer with 2 years of professional experience in React and TypeScript, plus a design-school background. Cares about accessibility and small, fast UIs.

EXPERIENCE
Frontend Developer, Harbor & Pine Studio (2023 - present)
- Build client marketing sites and dashboards in React, TypeScript and Tailwind CSS.
- Moved a 40-component library to Storybook; cut design/dev handoff questions by about half.
- Fixed keyboard and screen-reader issues across 3 client apps (WCAG 2.1 AA audits).
- Wrote Jest and Testing Library tests for form flows; added a Playwright smoke suite.

Web Development Intern, Orchard Row Media (summer 2022)
- Built landing pages in HTML, CSS and vanilla JavaScript.
- Helped migrate a WordPress theme to Next.js.

PROJECTS
- Trailhead Log: a hiking journal PWA (React, IndexedDB, service worker).
- Palette Pal: color-contrast checker published on npm, 300 weekly downloads.

SKILLS
JavaScript, TypeScript, React, Next.js, Tailwind CSS, HTML/CSS, Jest, Testing Library, Playwright, Git, Figma, accessibility (WCAG)

EDUCATION
B.A. Interactive Media, Lakeshore College of Art and Design, 2022
`,
};

export const RESUMES: ResumeFixture[] = [RESUME_BACKEND, RESUME_FRONTEND];
