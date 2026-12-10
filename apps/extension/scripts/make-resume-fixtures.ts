/** Generates the tiny fictional resume fixtures. Run: pnpm --filter extension fixtures:resume */
import { Document, Packer, Paragraph } from "docx";
import { mkdirSync, writeFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";

export const LINES = [
  "Jordan Example",
  "Senior Software Engineer",
  "7 years of experience building web platforms.",
  "Skills: JavaScript, TypeScript, React, Node.js, PostgreSQL, k8s, AWS, Go",
  "Acme Widgets, 2019 to present. Led a good team of five engineers.",
];
const dir = new URL("../test/fixtures/resume/", import.meta.url);
mkdirSync(dir, { recursive: true });

const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const page = pdf.addPage([600, 400]);
LINES.forEach((l, i) => page.drawText(l, { x: 20, y: 360 - i * 24, size: 11, font }));
writeFileSync(new URL("jordan-example.pdf", dir), await pdf.save());

const doc = new Document({ sections: [{ children: LINES.map((l) => new Paragraph(l)) }] });
writeFileSync(new URL("jordan-example.docx", dir), await Packer.toBuffer(doc));
