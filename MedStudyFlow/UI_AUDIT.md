# MT StudyFlow — Level F UI Audit & Design Direction

**Project:** MT StudyFlow (internal project identifiers remain `MedStudyFlow` for compatibility)  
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
- The app uses IBM Plex Sans Thai and Inter as its readable base. The owner supplied FC Vision Rounded Bold only; that face is used selectively for brand/display emphasis, while long-form Thai body text retains IBM Plex Sans Thai.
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
- **Typography:** use FC Vision Rounded Bold selectively for the wordmark, major headings, panel headings and primary buttons. Keep IBM Plex Sans Thai for paragraph/body text and Inter for numeric/compact Latin labels. The supplied archive contains Bold only, so the whole body is not forced into a heavy face.
- **Density:** show title, primary task and essential status first. Secondary details should move into supporting text, grouped sections or progressive disclosure in later phases—not be deleted.
- **Tone:** calm, confident and readable. Avoid bright color on every card, heavy shadows, excessive gradients or decorative UI that competes with study content.

## 4. F0/F1 implementation boundary

The first foundation pass introduces semantic design tokens and a separate design-system.css layer loaded after styles.css. Existing legacy class names and data-action hooks remain unchanged so page groups can migrate incrementally.

F1 currently standardizes:
- MT StudyFlow brand text in the app shell and PWA manifest; the `MT` monogram is a temporary text mark until the owner supplies the actual logo artwork.
- A larger baseline scale: body 16px, metadata generally 12–13px, navigation 15px, comfortable 44px controls and larger headings.
- Color, surface, border, semantic status and compatibility aliases for existing CSS variables.
- Thai/Latin typography families, text hierarchy and line-height tokens; FC Vision Rounded Bold is embedded as a selectively used display face (non-commercial project scope), while body copy stays IBM Plex Sans Thai.
- Spacing, radius, elevation, focus ring and motion tokens.
- App shell, page headings, primary surfaces, buttons, form controls, common status surfaces and reduced-motion behavior.

The first refinement also flattens selected nested panel/card groups, topic groups, review rows, recommendation items and quick links by using separators and shared surfaces rather than repeated card-on-card borders. Content and actions are retained.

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
