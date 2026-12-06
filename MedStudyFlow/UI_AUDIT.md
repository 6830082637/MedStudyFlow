# Level F — UI Audit & Design Direction

**Project:** MedStudyFlow  
**Branch:** feat/level-f-ui-foundation  
**Audit date:** 6 December 2026  
**Scope:** Static source audit of the current application shell, navigation, page renderers and stylesheet. This first pass does not change product logic or stored data.

## 1. Existing UI architecture

- The application is a single-page shell in index.html: fixed sidebar, sticky topbar, one main #pageContent render surface and a footer.
- Eight top-level navigation destinations are present: Dashboard, Learning Analytics, Study Recommendations, Subjects, Study Planner, LabMate, QuizGen and Settings.
- Page content is assembled by named render functions in app.js. QuizGen contains many secondary states (Flashcard builder/review, exam builder/session/results/review/history, bookmarks, annotation toolbar, scratchpad and draft center) that share the same render surface.
- The main visual stylesheet is styles.css (about 136 KB / 2,204 lines in this audit). It contains the original shell and many later component styles and media queries.
- The current stylesheet defines a small set of root variables, but many component colors, font sizes, spacing and radii are hard-coded in local rules.
- Responsive rules are distributed across several breakpoints from compact phones through large desktop sizes; future work should consolidate patterns only when each component has been checked.
- The app already uses IBM Plex Sans Thai and Inter. These are retained to avoid changing Thai text metrics and numeric styling all at once.
- The app and E2E tests rely on stable selectors such as #pageContent, .nav-item, .panel, .btn and data-action attributes. The design layer must not rename or repurpose them.

## 2. Main design issues found in source

1. **Inconsistent visual tokens:** root variables exist, but a substantial portion of component styling uses one-off hex colors and independent shadow/border values.
2. **Dense metadata:** several labels and supporting text styles are 8–10 px. This makes the overall hierarchy feel compressed, especially when many cards appear together.
3. **Uneven surfaces:** cards and panels use multiple independent border radii, borders and shadow values, so the application does not yet read as one cohesive product.
4. **Typography hierarchy:** heading sizes, supporting text, badges and metadata have grown organically as features were added; a common scale is needed before redesigning individual pages.
5. **Focus and interaction states:** some forms define local focus rules while other controls rely on browser defaults or component-specific rules. A global visible focus treatment is needed.
6. **Responsive complexity:** media queries are spread across the stylesheet. This is not necessarily wrong, but it increases the chance of layout drift as new visual rules are added.

## 3. Design direction — Calm Clinical Workspace

The chosen initial direction is a calm, modern clinical-study workspace rather than a flashy dashboard.

- **Canvas:** soft cool-neutral background, with white and lightly tinted surfaces for separation.
- **Navigation:** deep blue-green sidebar to retain a strong anchor and clear navigation contrast.
- **Primary action:** muted teal-blue for important actions and selected states; semantic green, amber, red and indigo remain reserved for status meaning.
- **Depth:** use thin borders, layered surface tints and subtle shadows. A stronger elevation is reserved for the hero or modal layers.
- **Typography:** keep IBM Plex Sans Thai for Thai UI text and Inter for numbers/compact Latin labels; establish a consistent scale and generous line height.
- **Density:** show title, primary task and essential status first. Secondary details should move into supporting text, grouped sections or progressive disclosure in later phases—not be deleted.
- **Tone:** calm, confident and readable. Avoid bright color on every card, heavy shadows, excessive gradients or decorative UI that competes with study content.

## 4. F0/F1 implementation boundary

The first foundation pass introduces semantic design tokens and a separate design-system.css layer loaded after styles.css. Existing legacy class names and data-action hooks remain unchanged so page groups can migrate incrementally.

F1 currently standardizes:
- Color, surface, border, semantic status and compatibility aliases for existing CSS variables.
- Thai/Latin typography families, text hierarchy and line-height tokens.
- Spacing, radius, elevation, focus ring and motion tokens.
- App shell, page headings, primary surfaces, buttons, form controls, common status surfaces and reduced-motion behavior.

This is a foundation, not the final redesign. Dense page-specific workflows will be refined in F2/F3 after visual review.

## 5. Visual review still required

This audit is based on source inspection. A rendered baseline screenshot set at desktop, tablet and mobile widths is still required during visual review before F0 can be marked fully complete. The new Preview should be checked against the following viewports:
- Desktop: 1440 × 900
- Tablet: 820 × 1180
- Mobile: 390 × 844

## 6. Guardrails

- Do not change authentication, Supabase tables/RLS, Cloud Sync, calendar import/sync, task logic, exam logic, scoring or user data as part of F0/F1.
- Keep all current page IDs, element IDs, data-action selectors and CSS hooks stable.
- Run the complete Unit and Browser E2E suites after shared styles are introduced.
- Continue on Preview branches; do not deploy Production directly.
