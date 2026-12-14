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

// MUST stay in sync with dnChan in engine.js. Finalized precedence (owner-confirmed Dec 2026):
// catering wins over app (App Catering stays Catering); anything app/online/google → App & Website;
// 3PD marketplaces → Delivery; blank or any unmatched (new/untagged) option → "No channel"
// (surfaced for tagging in admin, never guessed from the menu).
export function defaultChannelOfDining(dn: string): string {
  if (!dn) return "No channel";
  const s = String(dn);
  if (/ez\s?cater/i.test(s)) return "3PD Catering";
  if (/deliver\s?that/i.test(s)) return "3PD Catering";
  if (/catering/i.test(s)) return "Catering";
  if (/\bapp\b|online|google/i.test(s)) return "App & Website";
  if (/doordash|uber|grubhub|postmates/i.test(s)) return "Delivery";
  if (/deliver/i.test(s)) return "Delivery";
  if (/dine ?in|take ?out|phone|pickup|curbside/i.test(s)) return "In-store";
  return "No channel";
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

// Modifier group → high-level TYPE. MUST stay in sync with MOD_RULES / modType in engine.js (ported
// from the pipeline's modifier_rules.js). The admin editor pre-fills with these and stores deviations.
const MOD_RULES: [RegExp, string][] = [
  [/make it a meal deal/, "Add-ons"], [/how would you like your sauce/, "Sauce"], [/^size$/, "Size & catering trays"],
  [/a la carte|half trays$|pita sandwich tray|hummus & pita tray/, "Size & catering trays"],
  [/red bull|saratoga|jarritos|soda|fountain|^drinks$|canned drink/, "Beverage"], [/^desserts?$/, "Dessert & sides"],
  [/^fries$/, "Dessert & sides"], [/hummus sauce/, "Sauce"], [/hummus pita choice|pita bread|^pita( type)?$/, "Hummus & pita"],
  [/cheese & (hummus|dips)/, "Add-ons"], [/hummus/, "Hummus & pita"], [/protein cup|scoop meat|protein add on/, "Protein"],
  [/protein|combo/, "Protein"], [/rice|cater base/, "Rice"], [/cup of sauce|sauce add on/, "Sauce"], [/sauce/, "Sauce"],
  [/premium topping|additional toppings|topping add on/, "Toppings"], [/topping|salad/, "Toppings"], [/add ?ons?|add-ons/, "Add-ons"],
];
export function defaultModTypeOfGroup(gn: string): string {
  if (!gn || gn === "(no group)" || gn === "(No option group)") return "Other";
  const name = String(gn), n = name.toLowerCase();
  const isExtra = /^\s*(add\s*:\s*)?extra\b/i.test(name);
  const t = isExtra ? n.replace(/^\s*(add\s*:\s*)?extra\b\s*/, "") : n;
  const hit = MOD_RULES.find((r) => r[0].test(t));
  if (!hit) return "Other";
  return isExtra ? "Extra " + (hit[1] === "Hummus & pita" ? "Pita / Hummus" : hit[1]) : hit[1];
}

// For the section keys used by the admin editor / save action.
export function defaultForSection(sectionKey: string, value: string): string {
  if (sectionKey === "channelByMenu") return defaultChannelOfMenu(value);
  if (sectionKey === "channelByDining") return defaultChannelOfDining(value);
  if (sectionKey === "categoryByGroup") return defaultCategoryOfGroup(value);
  if (sectionKey === "modifierTypeByGroup") return defaultModTypeOfGroup(value);
  return "";
}
