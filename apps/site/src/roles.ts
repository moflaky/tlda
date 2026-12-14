import type { RoleFamily } from "@tlda/shared";

/**
 * Display names for the role families. Typed as a full Record so a new family in
 * `packages/shared` fails the typecheck here until it gets a label. (Type-only import:
 * the runtime list would pull zod into the bundle.)
 */
export const ROLE_LABELS: Record<RoleFamily, string> = {
  software: "Software engineering",
  data: "Data",
  ml_ai: "Machine learning and AI",
  infra: "Infrastructure and reliability",
  security: "Security",
  mobile: "Mobile",
  design: "Design",
  product: "Product",
  sales: "Sales",
  marketing: "Marketing",
  support: "Customer support",
  operations: "Operations",
  finance: "Finance",
  people: "People and recruiting",
  legal: "Legal",
  other: "Other",
};

export const ROLE_KEYS = Object.keys(ROLE_LABELS) as RoleFamily[];

export const roleLabel = (role: string | null): string =>
  role && role in ROLE_LABELS ? ROLE_LABELS[role as RoleFamily] : "Other";

/** US states and DC for the explore filter. */
export const US_STATES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};
