import skillMarkdown from "./no-ui-slop/SKILL.md?raw";

export interface CoachSkill {
  name: string;
  title: string;
  description: string;
  markdown: string;
}

export const NO_UI_SLOP_SKILL: CoachSkill = {
  name: "no-ui-slop",
  title: "No UI slop",
  description:
    "Build UI and product copy that fit MoneyMate instead of generic AI defaults: ground every answer in the product's real numbers and design system, cover every state, avoid filler slogans or emoji clutter, and verify accessibility.",
  markdown: skillMarkdown,
};

const UI_SKILL_TRIGGER_RE =
  /\b(no[- ]ui[- ]slop|ui\s+slop|design\s+system|design\.md|restyl|redesign|ui\s+review|ux\s+review|make\s+(?:this|the)\s+ui|less\s+generic|touch\s+target|contrast\s+check|glassmorphism)\b/i;

/**
 * Checks whether a prompt sent to the MoneyMate chatbot explicitly invokes or asks
 * about the `no-ui-slop` design skill / UI guidelines.
 */
export function isNoUiSlopSkillQuery(prompt: string): boolean {
  return UI_SKILL_TRIGGER_RE.test(prompt);
}

/**
 * Core communication rules derived from `no-ui-slop` that always apply to MoneyMate's
 * chatbot replies, plus progressive disclosure of the full skill when UI/UX guidance is requested.
 */
export function buildCoachSkillInstructions(prompt: string): string {
  const baseAntiSlopRules = [
    "Active skill — no-ui-slop communication & product rules:",
    "- Ground every number and claim in the user's actual ledger context; never invent balances, features, prices, or backend behavior.",
    "- Lead with the primary answer or number first, then one concrete next step if helpful.",
    "- Write specific, plain-English copy in MoneyMate's voice. Avoid filler slogans, vague praise, and decorative emojis.",
    "- When funds are low, negative, or empty, state the exact shortfall and give a realistic recovery step.",
  ].join("\n");

  if (!isNoUiSlopSkillQuery(prompt)) {
    return baseAntiSlopRules;
  }

  return `${baseAntiSlopRules}\n\nFull no-ui-slop skill reference (apply to the user's UI/UX question):\n${NO_UI_SLOP_SKILL.markdown}`;
}

/**
 * Deterministic local fallback reply when a user asks the MoneyMate chatbot about
 * the `no-ui-slop` skill or how MoneyMate's UI avoids generic AI defaults.
 */
export function buildNoUiSlopFallbackReply(): string {
  return [
    "MoneyMate uses the No UI Slop skill across its interface and coach:",
    "1) Understand & Materials — warm paper surfaces, forest-ink typography (Bricolage Grotesque + DM Sans), and one semantic palette in DESIGN.md with zero decorative gradients or glow.",
    "2) Build — real ledger math upfront, specific button labels, no emoji icons or cookie-cutter feature grids, and complete empty, loading, and error-recovery states.",
    "3) Review — verified at 390px mobile and 1440px desktop widths with 4.5:1 text contrast, visible keyboard focus, labelled inputs, and 44px touch targets.",
  ].join(" ");
}
