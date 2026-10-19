import { z } from "zod";

export const CONTRACT_TYPES = [
  "Employment Agreement",
  "Freelance / Independent Contractor Service Agreement",
  "Non-Disclosure Agreement (Mutual / One-Way NDA)",
  "Tenancy / Lease Agreement",
  "Loan / Personal Loan Agreement",
  "Partnership Agreement",
  "Shareholders Agreement",
  "Service Level Agreement (SLA)",
  "Sales / Supply Agreement",
  "Consultancy Agreement",
  "Software / SaaS Agreement",
  "Other / Not Sure",
] as const;

export type ContractType = (typeof CONTRACT_TYPES)[number];

export const JURISDICTIONS = [
  "Nigeria (Federal)",
  "Nigeria (Lagos State)",
  "Nigeria (FCT Abuja)",
  "Delaware / United States",
  "England & Wales / United Kingdom",
  "International / Unspecified",
] as const;

export type ContractJurisdiction = (typeof JURISDICTIONS)[number];

export const ContractSelectionSchema = z.object({
  contractType: z.enum(CONTRACT_TYPES),
  jurisdiction: z.enum(JURISDICTIONS),
});
