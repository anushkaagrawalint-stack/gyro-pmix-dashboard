// Built-in grouping defaults — MUST stay in sync with CHAN_MENU / dnChan / CATG_MAP in
// src/dashboard/engine.js. The admin editor pre-fills inputs with these (so owners see the
// mapping the PMIX is actually built with), and the save action stores only deviations from them.

export const DEFAULT_CHAN_BY_MENU: Record<string, string> = {
  "NEW Dine In Menu": "In-store",
  "NEW Online Menu": "App & Website",
  "NEW 3RD Party Menu (BOGO)": "Delivery",
  "NEW 3RD Party Menu": "Delivery",
  "Gyro Republic - Catering Menu": "Catering",
  "NEW Catering Menu": "Catering",
  "NEW EZCATER Menu": "3PD Catering",
};
export function defaultChannelOfMenu(menu: string): string {
  return DEFAULT_CHAN_BY_MENU[menu] ?? "Other";
}

// Mirrors the WBR line→channel grouping (see budgetConfig.ts) and dnChan in engine.js:
// App Delivery→Delivery, DeliverThat→3PD Catering, Postmates→Delivery, Curbside→App & Website.
export function defaultChannelOfDining(dn: string): string {
  const s = String(dn);
  if (/ez\s?cater/i.test(s)) return "3PD Catering";
  if (/deliver\s?that/i.test(s)) return "3PD Catering";
  if (/catering/i.test(s)) return "Catering";
  if (/^app\b/i.test(s) && /deliver/i.test(s)) return "Delivery";
  if (/doordash|uber|grubhub|postmates/i.test(s)) return "Delivery";
  if (/deliver/i.test(s)) return "Delivery";
  if (/^app\b/i.test(s)) return "App & Website";
  if (/curbside/i.test(s)) return "App & Website";
  if (/dine in|take ?out|phone/i.test(s)) return "In-store";
  return "Other";
}

export const DEFAULT_CAT_BY_GROUP: Record<string, string> = {
  "BYO Bowl": "Bowls",
  "Individual Bowls": "Bowls",
  Bowls: "Bowls",
  "Pita & Gyrito": "Pita & Gyrito",
  "Sides & Extras": "Sides",
  "Loaded Fries": "Sides",
  Drinks: "Drinks",
  Beverages: "Drinks",
  Dessert: "Desserts",
  Desserts: "Desserts",
  Deals: "Deals",
  "Catering Packages": "Catering",
  "Catering Menu": "Catering",
  "NEW EZCATER Menu": "Catering",
  "Group Tray": "Catering",
  "A La Carte Sides": "Catering",
  "A La Carte Protein Trays": "Catering",
};
export function defaultCategoryOfGroup(grp: string): string {
  return DEFAULT_CAT_BY_GROUP[grp] ?? "Other";
}

// For the section keys used by the admin editor / save action.
export function defaultForSection(sectionKey: string, value: string): string {
  if (sectionKey === "channelByMenu") return defaultChannelOfMenu(value);
  if (sectionKey === "channelByDining") return defaultChannelOfDining(value);
  if (sectionKey === "categoryByGroup") return defaultCategoryOfGroup(value);
  return "";
}
