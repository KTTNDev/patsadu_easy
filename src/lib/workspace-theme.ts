/** UI categories & Phase 21 Coastal Navy + Clean Slate tokens.
 * Keep document/print styles independent of these colors. */
export const PHASE21_TOKENS = {
  bgCanvas: "#F8FAFC",
  bgSurface: "#FFFFFF",
  bgA4Desk: "#EDF1F5",
  accentPrimary: "#05386B",
  accentHover: "#03254C",
  semanticSuccess: "#0D9488",
  borderHairline: "#E2E8F0",
} as const;

export const workspaceCategories = {
  home: "home", dashboard: "documents", templates: "documents", editor: "documents",
  register: "documents", tasks: "tasks", office: "tasks", projects: "projects",
  cases: "documents", procurement: "inventory", "plan-packs": "documents", "spending-plans": "reports", inventory: "inventory", reports: "reports", budget: "reports",
  calendar: "calendar", bookings: "calendar", laws: "reference",
  guide: "reference", settings: "reference",
} as const;
