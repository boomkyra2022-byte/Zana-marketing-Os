export interface NavItem {
  href: string;
  label: string;
}

export interface NavGroup {
  label: string;
  // CSS-safe key matching the `sidebar-group-{slug}` / `section-{slug}`
  // class names in app/globals.css and the SECTION_ACCENT map in
  // app/(dashboard)/dashboard/page.tsx — kept separate from `label` so
  // relabeling a group in the UI never silently breaks its color mapping.
  slug: 'intelligence' | 'strategy' | 'distribution' | 'analytics' | 'sales';
  items: NavItem[];
}

// Standalone items — outside the 4 quadrant groups, always first/last in the nav.
export const NAV_HOME: NavItem = { href: '/dashboard', label: 'Dashboard' };
export const NAV_SETTINGS: NavItem = { href: '/settings', label: 'Settings' };

// Grouped to match the Dashboard's 4-quadrant "AI Marketing Department" layout
// (app/(dashboard)/dashboard/page.tsx) — explicit user follow-up after seeing
// the redesigned Dashboard: "จัดแค่หน้า Dashboard หรอ แล้วแท็ปอื่นๆ จัดหน้าตาให้เข้ามา
// เป็นแท็ปเล็กๆด้วยได้ไหม" — same Intelligence/Strategy/Distribution/Analytics
// categories, applied to the top nav so it reads as organized small clusters
// instead of one long flat scrollable list of 11 links.
//
// Grouping logic (same reasoning as the Dashboard quadrants):
// - Intelligence = context/insight sources (Knowledge Base, Winners/Learnings)
// - Strategy = planning + reference data that feeds a creative plan
//   (Creative Generator, Flow Prompt Director, AI Video Prompt Studio, Products, Personas)
// - Distribution = tools that produce a publishable asset (Editor, Voiceover)
// - Analytics = tools that measure what already ran (Video Analyzer, Ads Automation)
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'AI Sales',
    slug: 'sales',
    items: [{ href: '/ai-chat', label: 'AI Chat' }]
  },
  {
    label: '01 · Intelligence',
    slug: 'intelligence',
    items: [
      { href: '/knowledge', label: 'Knowledge Base' },
      { href: '/winners', label: 'Winners / Learnings' }
    ]
  },
  {
    label: '02 · Strategy',
    slug: 'strategy',
    items: [
      // Creative Factory pipeline map (handoff §8.1, 10 Nov 2026).
      { href: '/creative-city', label: 'Creative City' },
      { href: '/creative-generator', label: 'Creative Generator' },
      { href: '/content-library', label: 'Content Library' },
      // Content Studio (2026-11-18) — JANGZANA per-client Brand Card + content
      // library (migration 0032). Separate from Content Library (ZANA pipeline).
      { href: '/content-studio', label: 'Content Studio (ลูกค้า)' },
      // Post Maker (migration 0038) — image posts in 3 sizes from the same Brand Card.
      { href: '/post-maker', label: 'Post Maker (ทำภาพโพสต์)' },
      { href: '/style-library', label: 'Style Library' },
      { href: '/flow-prompt', label: 'Flow Prompt Director' },
      // New, standalone module — spec doc "ZANA AI Video Prompt Studio —
      // Spec & Build Plan" (Claude Docs, 2026-09-24), P0. Deliberately a
      // separate nav entry from Flow Prompt Director, not a replacement —
      // explicit user decision when the two options were presented.
      { href: '/video-prompt-studio', label: 'AI Video Prompt Studio' },
      // Hook Library (2026-10-02) — 300 hooks / 15 สาย + AI adapt. Same data
      // the AI Video Prompt Studio "Hook" step uses (prompts/hook-library.ts).
      { href: '/hook-generator', label: 'Hook Generator' },
      { href: '/products', label: 'Products' },
      { href: '/pricing-calculator', label: 'คำนวณราคาขาย + กำไร' },
      { href: '/roas-calculator', label: 'คำนวณ ROAS Facebook' },
      { href: '/prompt-library', label: 'Prompt Library' },
      { href: '/models', label: 'Model Library' },
      { href: '/personas', label: 'Personas' }
    ]
  },
  {
    label: '03 · Distribution',
    slug: 'distribution',
    items: [
      { href: '/editor', label: 'Editor' },
      { href: '/voiceover', label: 'พากย์เสียง' },
      { href: '/tiktok-downloader', label: 'TikTok Downloader' }
    ]
  },
  {
    label: '04 · Analytics',
    slug: 'analytics',
    items: [
      // Ads Intelligence (2026-11-14) — Dashboard / Ad Spotlight / Creative
      // Fatigue / Video Ads on live Meta data, ZANA's own take on MaxxGPT.
      { href: '/ads-intelligence', label: 'Ads Intelligence' },
      { href: '/video-analyzer', label: 'Video Analyzer' },
      { href: '/ads', label: 'Ads Automation' }
    ]
  }
];

// Flat list kept for anything that still wants every link in order — no
// current call site needs it (only top-nav.tsx imports from this file), but
// cheap to keep for back-compat.
export const NAV_ITEMS: NavItem[] = [NAV_HOME, ...NAV_GROUPS.flatMap((g) => g.items), NAV_SETTINGS];
