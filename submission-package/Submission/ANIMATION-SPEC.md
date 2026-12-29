# AYUNEX — Motion & Animation Design Specification

Recommended Framer Motion / CSS transition choreography (keeping 60fps smoothness on 8 GB RAM dual-core laptops and respecting `prefers-reduced-motion`).

## 1. Page & Panel Transitions
- **View Switch:** Subtle opacity (`0 → 1`) + `translateY(8px → 0)` over `180ms cubic-bezier(0.22, 1, 0.36, 1)`.
- **Sidebar Active Pill:** Shared layout spring (`stiffness: 380, damping: 32`) sliding the active border glow between navigation items.
- **Mobile Drawer:** Slide-in `translateX(-100% → 0)` (`220ms ease-out`) with dimmed blurred backdrop.

## 2. Mission DAG Wave Animation
- **Stage Cascade:** Nodes stagger in column by column (`Wave 1 → 2 → 3 → 4`, `45ms` delay per node).
- **Active Node Pulse:** Gentle border glow ring (`opacity: 0.35 → 0.9`, `1.3s ease-in-out infinite`) — already implemented via `.pulse-active`.
- **Edge Progress:** Dashed SVG stroke offset animation flowing from completed parent node to newly running child wave; turns solid emerald `#34D399` once verified.
- **Completion Snap:** Single crisp scale settle (`1.03 → 1.0`, `160ms`) with subtle emerald tint fill.

## 3. Security & Trust Animations
- **DLP Redaction Reveal:** Redacted `[REDACTED_SECRET]` tokens highlight briefly (`300ms` amber flash) so judges *see* secrets being scrubbed before leaving the browser.
- **Approval Modal:** Scale (`0.96 → 1.0`) + backdrop blur fade-in (`160ms`), defaulting focus clearly to **Deny Action**.
- **SHA-256 Chain Verify:** Sequential left-to-right checkmark sweep across receipts (`35ms` stagger) ending with the green **Integrity Verified** banner.

## 4. Workflow & Scheduler Animations
- **Live Run Progress:** Compact sliding progress bar inside the workflow card header while `/api/jobs` or `/api/cron` executes.
- **Notification Arrival:** Toast slide-in from top-right of the workspace with gentle spring settle and auto-dim after user reads.

## Accessibility Guard
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```
