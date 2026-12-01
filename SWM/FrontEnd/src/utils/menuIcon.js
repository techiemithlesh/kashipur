// Icons that draw a dollar ($) symbol. Menus store icon names in the database,
// so any of these is shown as the Indian rupee sign instead.
const DOLLAR_ICON_PATTERN = /dollar|usd|^gicash$|^gimoneystack$|^gitakemymoney$|^gipaymoney$|^gireceivemoney$|^famoney$/i;

export const RUPEE_ICON_NAME = "FaRupeeSign";

/** Returns the icon name to render for a stored menu icon (dollar icons -> rupee). */
export const normalizeMenuIcon = (iconName) => {
  const name = String(iconName || "").trim();
  if (!name) return name;
  return DOLLAR_ICON_PATTERN.test(name) ? RUPEE_ICON_NAME : name;
};
