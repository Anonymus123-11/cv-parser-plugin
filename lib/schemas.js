/**
 * The shared CareerPilot file formats, taken from the plugin brief (§11.0).
 *
 * Every tool that receives facts or profile data validates it with these
 * schemas before anything is written.
 *
 * @module careerpilot-profile/schemas
 */

import { z } from 'zod'

export const FactType = z.enum([
  'role',
  'project',
  'achievement',
  'skill',
  'education',
  'certificate',
  'preference',
])

export const Fact = z.object({
  id: z.string(), // "f_" + 8 random base36 chars
  type: FactType,
  text: z.string().min(1), // one claim
  dates: z.string().nullable(), // as written, e.g. "2023-03 – 2024-08"
  metric: z.string().nullable(), // e.g. "-40% p95 latency"
  source: z.string(), // upload file name, or "user"
  status: z.enum(['pending', 'confirmed']),
  possibleDuplicateOf: z.string().nullable(),
})

export const ProfileData = z.object({
  basics: z.object({
    name: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    location: z.string().nullable(),
    links: z.array(z.string()),
    summary: z.string().nullable(),
  }),
  targetRoles: z.array(z.string()),
  seniority: z.enum(['intern', 'fresher', 'junior', 'mid', 'senior', 'lead']).nullable(),
  locations: z.array(z.string()),
  remoteOk: z.boolean(),
  dealBreakers: z.array(z.string()),
  searchKeywords: z.array(z.string()),
  skills: z.array(z.object({ name: z.string(), factIds: z.array(z.string()) })),
  gapQuestions: z.array(z.string()),
})

export const Profile = z.object({
  version: z.number().int().min(1),
  confirmedAt: z.string().nullable(), // ISO time
  data: ProfileData,
})

export const JobStatus = z.enum(['saved', 'tailoring', 'ready', 'applied', 'dismissed'])

export const Job = z.object({
  id: z.string(),
  url: z.string(), // canonical URL, or "manual:<hash>"
  title: z.string(),
  company: z.string(),
  location: z.string().nullable(),
  description: z.string(),
  language: z.enum(['en', 'vi']),
  matchScore: z.number().int().min(0).max(100).nullable(),
  matchReason: z.string().nullable(),
  matchedFactIds: z.array(z.string()),
  missingMustHaves: z.array(z.string()),
  status: JobStatus,
  savedAt: z.string(),
})

export const CvVersion = z.object({
  version: z.number().int().min(1),
  language: z.enum(['en', 'vi']),
  usedFactIds: z.array(z.string()),
  changes: z.string(),
  instruction: z.string().nullable(),
  needsInput: z.array(z.string()),
  compiled: z.boolean(),
  compileError: z.string().nullable(),
  createdAt: z.string(),
})

export const ReviewScores = z.object({
  jdFit: z.number().int().min(1).max(5),
  keywords: z.number().int().min(1).max(5),
  impact: z.number().int().min(1).max(5),
  companyFit: z.number().int().min(1).max(5),
  clarity: z.number().int().min(1).max(5),
  truthfulness: z.number().int().min(1).max(5),
  latexQuality: z.number().int().min(1).max(5),
})

export const Review = z.object({
  version: z.number().int().min(1), // the CV version reviewed
  scores: ReviewScores,
  blockingIssues: z.array(z.string()),
  suggestions: z.array(z.string()),
  needsInput: z.array(z.string()),
  verdict: z.enum(['APPROVE', 'REVISE']), // what the reviewer said
  approved: z.boolean(), // what the code decided
  createdAt: z.string(),
})

/** One fact handed to `facts_add`, before the plugin assigns id and status. */
export const FactInput = z.object({
  type: FactType,
  text: z.string().min(1),
  dates: z.string().nullable().optional(),
  metric: z.string().nullable().optional(),
  possibleDuplicateOf: z.string().nullable().optional(),
})

/** `facts_update` patch: every field optional, at least one meaningful. */
export const FactPatch = z.object({
  type: FactType.optional(),
  text: z.string().min(1).optional(),
  dates: z.string().nullable().optional(),
  metric: z.string().nullable().optional(),
  status: z.enum(['pending', 'confirmed']).optional(),
})
