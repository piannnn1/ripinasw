// ============================================
// Vireon - Rules Storage (JSON file DB)
// Simple, no-dependency persistence layer.
// Swap for SQLite/Postgres in production.
// ============================================

import fs from "fs";
import path from "path";
import { v4 as uuidv4 } from "crypto";
import type { Rule, ActivityEntry, CreateRulePayload } from "@/types";

// ── File paths ────────────────────────────────────────────────────────────────

function getRulesPath(): string {
  return path.resolve(process.env.RULES_DB_PATH || "./data/rules.json");
}

function getActivityPath(): string {
  return path.resolve(process.env.ACTIVITY_DB_PATH || "./data/activity.json");
}

function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// ── Generic read/write ────────────────────────────────────────────────────────

function readJSON<T>(filePath: string, fallback: T): T {
  try {
    ensureDir(filePath);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON<T>(filePath: string, data: T): void {
  ensureDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

// ── Rules CRUD ────────────────────────────────────────────────────────────────

export function getRules(): Rule[] {
  return readJSON<Rule[]>(getRulesPath(), []);
}

export function getRuleById(id: string): Rule | undefined {
  return getRules().find((r) => r.id === id);
}

export function getRulesByOwner(ownerAddress: string): Rule[] {
  return getRules().filter(
    (r) => r.ownerAddress.toLowerCase() === ownerAddress.toLowerCase()
  );
}

/**
 * Creates a new rule and persists it.
 * baselinePrice and pool metadata must be resolved before calling this.
 */
export function createRule(
  payload: Omit<Rule, "id" | "createdAt" | "status">
): Rule {
  const rules = getRules();

  // Generate unique ID using timestamp + random suffix
  const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const newRule: Rule = {
    ...payload,
    id,
    status: "ACTIVE",
    createdAt: new Date().toISOString(),
  };

  rules.push(newRule);
  writeJSON(getRulesPath(), rules);
  return newRule;
}

export function updateRule(id: string, updates: Partial<Rule>): Rule | null {
  const rules = getRules();
  const index = rules.findIndex((r) => r.id === id);
  if (index === -1) return null;

  rules[index] = { ...rules[index], ...updates };
  writeJSON(getRulesPath(), rules);
  return rules[index];
}

export function deleteRule(id: string): boolean {
  const rules = getRules();
  const filtered = rules.filter((r) => r.id !== id);
  if (filtered.length === rules.length) return false;
  writeJSON(getRulesPath(), filtered);
  return true;
}

/**
 * Returns only rules that are ACTIVE and should be monitored.
 */
export function getActiveRules(): Rule[] {
  return getRules().filter((r) => r.status === "ACTIVE");
}

// ── Activity log ──────────────────────────────────────────────────────────────

export function getActivity(limit = 50): ActivityEntry[] {
  const all = readJSON<ActivityEntry[]>(getActivityPath(), []);
  // Most recent first
  return all.slice(-limit).reverse();
}

export function getActivityByRule(ruleId: string): ActivityEntry[] {
  const all = readJSON<ActivityEntry[]>(getActivityPath(), []);
  return all.filter((a) => a.ruleId === ruleId).reverse();
}

export function logActivity(entry: Omit<ActivityEntry, "id" | "timestamp">): ActivityEntry {
  const activity = readJSON<ActivityEntry[]>(getActivityPath(), []);

  const newEntry: ActivityEntry = {
    ...entry,
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
  };

  activity.push(newEntry);

  // Keep only last 500 entries to prevent unbounded growth
  const trimmed = activity.slice(-500);
  writeJSON(getActivityPath(), trimmed);
  return newEntry;
}
