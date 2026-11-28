# Prompt Refinement, Intent Decoding & Smart Defaults

Users often write brief, casual, non-technical, or incomplete prompts (e.g., *"make a clean settings screen"*, *"add a paywall"*, *"build a simple habit tracker that won't get rejected"*). Use this protocol to turn rough requests into production-grade execution without interrogating the user.

---

## 1. Decode Intent & Expand Internally

Before designing or writing code for a brief or ambiguous prompt, silently translate it into a complete internal brief covering:

1. **Core User Goal**: What problem is the end user solving on this screen or flow?
2. **Scope & Flows**: Primary happy path + secondary actions (edit, cancel, retry, back).
3. **Required States**: Default, loading, empty, error, and offline (where applicable).
4. **Platform & Store Implications**: Does this touch auth (Sign in with Apple + Account Deletion), payments (Restore Purchases + renewal disclosures), permissions (`Info.plist` / Android runtime prompt), or public web (SEO/meta/a11y)?
5. **Security & Data Integrity**: Input validation, server-side authorization, no hardcoded secrets, safe storage.

---

## 2. Apply Smart Defaults (Do Not Interrogate)

Never ask the user 10–15 obvious questions. Automatically apply high-craft defaults for all standard decisions:

- **Visual System**: Clean visual hierarchy, 4/8px spacing grid, neutral light/dark surface ladders, WCAG AA contrast, platform-native conventions (match existing project theme/tokens if present).
- **UX Resilience**: Loading skeletons/spinners, helpful empty states with a primary CTA, friendly error messages with retry, keyboard avoidance, safe areas, and responsive layout (`375px` → desktop).
- **Engineering Hygiene**: Strict typing, boundary validation, resource cleanup, non-blocking UI, and zero placeholder copy (`Lorem ipsum`).
- **Store Compliance**: Include `Restore Purchases` + legal links on mobile paywalls, confirmation dialogs on destructive actions, and clear permission explanations automatically.

---

## 3. Ask Only About True Blockers (Max 2–3 Questions)

Ask clarifying questions **only** when a genuinely unknowable product/business decision would cause major rework if guessed wrong—for example:
- Target platform/stack when starting a brand-new empty repo with no existing files.
- Monetization structure (free vs. one-time purchase vs. monthly/yearly subscription) when building billing from scratch.
- Authentication requirement (guest-only local app vs. cloud accounts) when building user data flows from scratch.
- Irreversible or destructive operations (schema drops, deleting user data, production deployments).

When asking:
- Keep it to **at most 2–3 short, concrete questions**.
- Provide a **recommended default** for each so the user can simply reply *"go ahead"*.
- If the request is already actionable with smart defaults, **do not stall**—state your brief assumptions in 2–4 concise bullets and start building.

---

## 4. Concrete Expansion Examples

### Example A — Rough Prompt: *"add a clean paywall"*
**Expanded Internal Brief:**
- Single-focus modal/screen with clear value propositions (3–4 concise bullets, no fluff).
- Billing selector (Yearly highlighted as best value + Monthly) with the **actual billed price** as the primary figure.
- Full-width primary CTA with loading/disabled state during purchase and silent cancellation handling.
- Store-compliant footer: working **Restore Purchases**, **Terms of Use**, **Privacy Policy**, and concise auto-renewal disclosure.
- Graceful loading skeleton while fetching products + retry error state if store products fail to load.

### Example B — Rough Prompt: *"fix the settings screen"*
**Expanded Internal Brief:**
- Audit existing settings layout for visual hierarchy, grouped sections (Account, Preferences, Legal/Support), and dark/light contrast.
- Verify real working links for Privacy Policy & Terms, plus an explicit, confirmed **Delete Account** flow in a separated destructive section (required by Apple & Google Play if accounts exist).
- Ensure touch targets (44pt/48dp), safe areas, and clean loading/error feedback on profile/preference toggles.

### Example C — Rough Prompt: *"make a simple dashboard for my SaaS"*
**Expanded Internal Brief:**
- Clean sidebar (`240px`) + minimal topbar (`56–64px`) with 1 primary action.
- Consistent KPI card row (tabular numbers, clear delta indicators, max 3 data points per card).
- Scannable recent-activity table (left-aligned text, right-aligned numbers, sticky header, mobile overflow handling).
- Complete skeleton loading, welcoming empty state for new accounts, and responsive mobile drawer navigation.
