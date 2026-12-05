# Worldseed — Mobile-First Game UI Architecture & Implementation Specification

## 1. Mission

Act as a Senior Game Architect, Mobile UI/UX Architect, and Frontend Engineering Lead.

Design and implement Worldseed as a mobile-first game experience with a robust, adaptive, and visually polished interface.

The primary objective is to guarantee that the game remains visually consistent, readable, accessible, and fully interactive across mobile phones, tablets, foldables, and desktop screens.

This is not a desktop interface that has been scaled down to fit mobile devices.

Build a responsive game interface specifically designed for mobile interaction and constrained screen dimensions.

Prioritize:
- Zero unintended UI overlap.
- Zero missing or clipped critical text.
- Zero inaccessible interactive elements.
- Zero unintended horizontal overflow.
- Consistent visual hierarchy.
- Predictable layout behavior across viewport sizes.
- Reliable game-world and HUD separation.

Do not compromise gameplay or visual quality to achieve responsiveness.

## 2. UI Design Direction

Create a polished, immersive, modern game interface.

The visual experience should feel like a real game rather than a conventional SaaS dashboard or administrative application.

### Visual principles

- Game-first visual composition.
- Immersive illustrations and scene backgrounds.
- Clear separation between gameplay and interface elements.
- Modern typography with strong readability.
- Carefully controlled shadows, gradients, borders, and depth.
- Consistent spacing and visual hierarchy.
- Attractive interactive controls with clear touch feedback.
- Responsive composition without unnecessary visual clutter.

Avoid:
- Excessive glassmorphism and blur.
- Uncontrolled neon effects.
- Excessive borders and cards.
- Dense dashboard-style layouts.
- Tiny text and controls.
- Arbitrary positioning.
- Decorative effects that reduce readability.
- Desktop-only UI patterns.

The game-world visual style must follow the current game scene and player-generated content. Do not impose a fixed dark fantasy, sci-fi, or other visual theme across all rounds.

## 3. Game Interface Architecture

Separate the interface into three independent layers.

### Layer A — Game World

Responsible for:
- Game scenes and environments.
- Characters and objects.
- Camera and world rendering.
- World animations.
- Game-world interactions.

The game world must adapt to the available gameplay viewport without distorting important objects or compromising the intended composition.

### Layer B — Game HUD

Responsible for:
- Player status.
- Game resources.
- Objectives and progression.
- Navigation.
- Persistent gameplay controls.

HUD positioning must remain independent of camera movement and world zoom.

### Layer C — Interaction Layer

Responsible for:
- Dialogue panels.
- Player input.
- Choices and contextual actions.
- Menus and dialogs.
- Notifications and temporary overlays.

Interaction panels must adapt to available space and must never permanently obscure important gameplay information.

These three layers must have clear ownership and lifecycle management.

## 4. Mobile-First Responsive Constraints

All screens MUST follow these requirements:

1. Design for mobile viewports first.
2. Use flexible layouts rather than fixed-width page containers.
3. Avoid fixed heights for dynamic text and content.
4. Use content-driven sizing.
5. Support automatic text wrapping.
6. Support long titles, descriptions, dialogue, and player-generated content.
7. Prevent text from overlapping other components.
8. Prevent interactive elements from overlapping.
9. Prevent unintended clipping and hidden content.
10. Avoid unintended horizontal scrolling.
11. Support portrait and landscape orientations.
12. Adapt layouts when viewport dimensions change.
13. Respect device safe areas and system navigation.
14. Handle virtual keyboard visibility.
15. Ensure fixed navigation never obscures content.

Use CSS Grid, Flexbox, intrinsic sizing, min-width: 0, min-height: 0, and appropriate overflow strategies.

Avoid absolute positioning for primary content layout.

Absolute positioning is permitted only for intentional game-world elements, decorations, and controlled overlays.

Never use arbitrary CSS patches to hide layout problems.

## 5. Responsive Layout Strategy

Implement adaptive layouts based on available viewport dimensions.

Use these initial breakpoint classes:

- Compact: below 600px.
- Medium: 600–839px.
- Expanded: 840–1199px.
- Large: 1200–1599px.
- Extra large: 1600px and above.

These are starting points, not rigid device classifications.

### Mobile layout

- Prioritize the game world.
- Use a compact HUD.
- Position dialogue and player input in an accessible lower interaction region when appropriate.
- Use vertically stacked content.
- Avoid unnecessary side panels.
- Use expandable or collapsible secondary information.
- Keep primary gameplay controls within comfortable thumb reach.

### Tablet layout

- Provide more room for gameplay and interaction panels.
- Use adaptive two-pane layouts when appropriate.
- Avoid simply enlarging mobile components.

### Desktop layout

- Take advantage of available horizontal space.
- Support richer gameplay composition.
- Use side panels where they improve usability.
- Maintain constrained content widths and balanced visual hierarchy.

Never assume a fixed aspect ratio such as 16:9.

## 6. Typography and Content Integrity

All text must remain readable and accessible.

Recommended baseline:

- Primary heading: 24–32px.
- Section heading: 18–22px.
- Body text: 16px.
- Secondary text: 14px.
- Critical gameplay text: minimum 16px.
- Interactive labels: 14–16px.

Requirements:

- Dynamic text containers must grow or become intentionally scrollable.
- Critical content must never be silently truncated.
- Ellipsis must not be used for essential gameplay information.
- Long unbroken strings must not break the layout.
- Support variable-length localized text.
- Support font scaling.
- Maintain sufficient contrast.
- Use centralized typography tokens.

Test with short, normal, and extremely long content.

## 7. Touch Interaction and Navigation

- Use touch-first interaction patterns.
- Target at least 44x44 CSS pixels for primary interactive controls.
- Provide sufficient spacing between interactive elements.
- Never rely exclusively on hover interactions.
- Provide pressed, selected, disabled, and loading states.
- Avoid conflicting touch gestures.
- Define clear interaction ownership.
- Prevent background gameplay interactions when blocking modals are active.
- Ensure important controls remain accessible in landscape and compact viewports.

## 8. Layout, Scrolling, and Overlay Management

Implement centralized layout and overlay management.

Requirements:

- Every screen must explicitly define its scrolling behavior.
- Avoid accidental nested scrolling.
- Ensure all scrollable content is reachable.
- Modal dialogs must adapt to available viewport height.
- Fixed and sticky elements must respect safe areas.
- Notifications must not obscure critical gameplay controls.
- Tooltips must reposition when viewport boundaries are reached.
- Define a centralized z-index scale.

Recommended layer hierarchy:

- L0: Background.
- L10: Game world.
- L20: Game HUD.
- L30: Interactive panels.
- L40: Menus and dialogs.
- L50: Notifications and tooltips.
- L60: Critical system overlays.

Do not allow components to introduce arbitrary z-index values.

## 9. Component Architecture

Create reusable, independently testable UI primitives.

Recommended components:

- ResponsiveContainer
- SafeAreaContainer
- ScreenLayout
- ScrollContainer
- TextBlock
- AdaptivePanel
- ResponsiveGrid
- HUDContainer
- ModalManager
- OverlayManager
- TouchTarget
- LayoutObserver

Requirements:

- Centralize design tokens.
- Centralize responsive breakpoints.
- Centralize spacing and typography.
- Avoid duplicate layout implementations.
- Avoid global CSS side effects.
- Define component sizing and overflow behavior.
- Preserve component identity during state changes.
- Separate game rendering from application-level UI.

Do not create unnecessary abstractions. Reuse existing project components where appropriate.

## 10. Worldseed-Specific Game Constraints

### Dialogue and narrative

- Dialogue must support variable-length content.
- Dialogue panels must expand or scroll appropriately.
- New dialogue must not unexpectedly replace unread content.
- Player input must remain accessible.
- Dialogue progression must follow explicit game state.

### Game scenes

- Scene transitions must not duplicate HUD elements.
- Previous scene overlays must be cleaned up.
- Camera movement must not affect fixed interface elements.
- Responsive layout must be recalculated when scene dimensions change.

### Gameplay interactions

- Modal interactions must take priority over background gameplay.
- Touch events must have one clearly defined owner.
- A single user action must not trigger multiple conflicting actions.
- Critical gameplay information must remain visible.

### Aspect ratio

- Use an explicit game-world scaling strategy.
- Keep UI scaling independent from world-camera zoom.
- Preserve important game objects within the playable region.
- Use intentional letterboxing or adaptive composition when necessary.

## 11. Mandatory Quality Gates

Every UI implementation must pass all seven quality gates.

### Gate 1 — Architecture Compliance

Verify component ownership, reusable components, design tokens, and game-world/HUD separation.

### Gate 2 — Responsive Layout Validation

Test all required viewport sizes, aspect ratios, and orientations.

### Gate 3 — Visual Integrity

Detect:
- Unintended element overlap.
- Text clipping.
- Horizontal overflow.
- Broken alignment.
- Elements outside visible boundaries.
- Controls obscured by overlays.

### Gate 4 — Content Integrity

Verify:
- Dynamic text.
- Long dialogue.
- Localized text.
- Accessibility scaling.
- Content visibility.

### Gate 5 — Interaction Validation

Verify:
- Touch target dimensions.
- Touch event ownership.
- Modal behavior.
- Scrolling.
- Keyboard interactions.
- Navigation accessibility.

### Gate 6 — Visual Regression

Capture screenshots and compare against approved baselines.

Investigate unexpected changes, especially after modifying shared components.

### Gate 7 — Runtime Stability

Verify:
- Scene transitions.
- State consistency.
- UI lifecycle cleanup.
- Rendering performance.
- Resource management.
- Repeated interaction behavior.

A successful build does not constitute UI quality approval.

## 12. Mandatory Test Viewports

At minimum, test:

| Profile | Viewport |
|---|---|
| Small mobile | 320x568 |
| Standard mobile | 375x667 |
| Modern mobile | 390x844 |
| Large mobile | 430x932 |
| Tablet | 768x1024 |
| Desktop | 1366x768 |
| Large desktop | 1920x1080 |

Also test:
- Portrait.
- Landscape.
- Long dialogue.
- Long player-generated content.
- Open virtual keyboard.
- Modal overlays.
- Notifications.
- Rapid state changes.
- Browser viewport resizing.

Use Playwright for browser automation and screenshot testing where applicable.

Use DOM geometry assertions to detect unintended intersections and overflow.

Do not rely exclusively on screenshots to determine layout correctness.

## 13. Acceptance Criteria

A feature cannot be considered complete until:

- Zero critical UI defects.
- Zero unintended component overlaps.
- Zero clipped critical text.
- Zero missing critical content.
- Zero inaccessible primary controls.
- Zero unintended horizontal overflow.
- All mandatory viewport tests pass.
- All seven quality gates pass.
- No critical runtime errors.
- Evidence is available for verification.

Medium and low-severity visual issues must be documented and reviewed.

Critical and high-severity defects MUST block acceptance.

Exceptions require explicit human approval and documented justification.

## 14. Implementation Workflow

Before implementing:

1. Inspect the existing codebase and game architecture.
2. Identify the current rendering technology and UI framework.
3. Inspect existing scenes, components, CSS, and layout dependencies.
4. Identify existing responsive behavior and visual defects.
5. Create an implementation plan.
6. Identify reusable components and architecture changes.
7. Define a viewport testing strategy.

During implementation:

1. Establish centralized design tokens.
2. Implement or improve responsive layout primitives.
3. Separate game-world rendering from HUD and interaction layers.
4. Refactor screens to use reusable components.
5. Fix layout and content integrity issues.
6. Implement responsive behavior.
7. Add automated layout assertions.
8. Add screenshot regression tests.

After implementation:

1. Run all available tests.
2. Test every mandatory viewport.
3. Capture screenshots.
4. Inspect visual defects.
5. Fix all critical and high-severity issues.
6. Re-run the complete quality pipeline.
7. Produce an implementation and validation report.

## 15. Final Deliverables

Provide:

1. Architecture assessment of the existing implementation.
2. Identified UI and responsive design problems.
3. Proposed component architecture.
4. Implemented responsive UI.
5. Centralized design tokens and layout constraints.
6. Automated layout integrity tests.
7. Visual regression test coverage.
8. Screenshots from representative mobile, tablet, and desktop viewports.
9. Quality gate results.
10. Remaining issues and documented exceptions.

## Final Engineering Principle

Treat UI constraints as enforceable engineering contracts, not optional design recommendations.

The responsibility of the implementation agent is not merely to produce a visually attractive screen.

It must produce a UI that remains correct, readable, accessible, and interactive under real-world device constraints, dynamic content, and changing gameplay states.

Never declare UI implementation complete based solely on successful compilation or a single desktop screenshot.
- Every screen title, signboard and full-screen pane (Backpack, Journey Log) must reserve space for the whole top-right HUD button row (inventory, START OVER, WHAT NEXT?), and any change to that row or those headers must be checked for overlap in room and garden, with panes open, at 320x568 and 568x320.
- At 320x568 and 568x320, check the room with a dialogue line and the object action bar showing (fresh start, after SEARCH/LOOT and after other actions), and never let dialogue auto-scroll (`keepDialogueInView`) or added content push the room signboard under the HUD button row or above the screen.
