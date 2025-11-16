import { z } from "zod";

const money = z.number().int().nonnegative();

export const VariableCategory = z.object({
  id: z.number().int(),
  name: z.string(),
  percent: z.number().int(),
  isSavings: z.boolean(),
  priority: z.number().int(),
  balanceCents: money
}).passthrough();

export const FixedPlan = z.object({
  id: z.number().int(),
  name: z.string(),
  totalCents: money,
  fundedCents: money,
  priority: z.number().int(),
  dueOn: z.string() // ISO
}).passthrough();

export const Transaction = z.object({
  id: z.number().int(),
  kind: z.enum(["variable_spend", "fixed_payment"]).or(z.string()),
  amountCents: money,
  occurredAt: z.string()
}).passthrough();

export const Dashboard = z.object({
  totals: z.object({
    incomeCents: money,
    variableBalanceCents: money,
    fixedRemainingCents: money
  }).passthrough(),
  variableCategories: z.array(VariableCategory),
  fixedPlans: z.array(FixedPlan),
  recentTransactions: z.array(Transaction)
}).passthrough();

export const IncomeResult = z.object({
  incomeEventId: z.number().int(),
  fixedAllocations: z.array(z.object({
    id: z.number().int(),
    amountCents: money,
    fixedPlanId: z.number().int().nullable()
  }).passthrough()),
  variableAllocations: z.array(z.object({
    id: z.number().int(),
    amountCents: money,
    variableCategoryId: z.number().int().nullable()
  }).passthrough()),
  remainingUnallocatedCents: money
}).passthrough();

export const TransactionsList = z.object({
  items: z.array(z.object({
    id: z.number().int(),
    kind: z.enum(["variable_spend", "fixed_payment"]).or(z.string()),
    amountCents: z.number().int().nonnegative(),
    occurredAt: z.string()
  }).passthrough()),
  page: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative()
}).passthrough();
export type TransactionsListT = z.infer<typeof TransactionsList>;