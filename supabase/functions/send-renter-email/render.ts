// Fills a renter email template. Pure, so vitest renders every template exactly as send-renter-email does.
//
// Placeholders:
//   {{NAME}}                       the value, HTML-escaped (operator-entered text must never inject markup)
//   {{#NAME}} ... {{/NAME}}        kept only when NAME is non-empty (the car photo, the city, a done step)
//   {{^NAME}} ... {{/NAME}}        kept only when NAME is empty
// Sections do not nest a section of the same name.

export type TemplateVars = Record<string, string | number | boolean | undefined | null>;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const truthy = (v: TemplateVars[string]): boolean =>
  v !== undefined && v !== null && v !== false && String(v) !== "";

/** Every variable a template names, in placeholders and section tags. Each must be supplied (empty is fine). */
export function requiredVariables(template: string): string[] {
  const names = Array.from(template.matchAll(/\{\{[#^/]?(\w+)\}\}/g), (m) => m[1]);
  return Array.from(new Set(names));
}

/** Missing (undefined or null) variables, checked before filling: filling turns a missing value into "". */
export function missingVariables(template: string, vars: TemplateVars): string[] {
  return requiredVariables(template).filter((k) => vars[k] === undefined || vars[k] === null);
}

function resolveSections(template: string, vars: TemplateVars): string {
  let out = template;
  // Repeat so a section inside another (different name) is resolved too.
  for (let i = 0; i < 5; i += 1) {
    const next = out.replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (_, kind: string, key: string, inner: string) => {
      const on = truthy(vars[key]);
      return (kind === "#" ? on : !on) ? inner : "";
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

export function fillHtml(template: string, vars: TemplateVars): string {
  return resolveSections(template, vars).replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined || v === null || v === false ? "" : escapeHtml(String(v));
  });
}

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ", "&middot;": "·", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'",
  "&rsquo;": "’", "&ndash;": "–", "&mdash;": "—", "&#9679;": "", "&#10003;": "✓", "&zwnj;": "",
};

/** A readable plain-text part: one line per block, no hidden preheader, no head. */
export function plainText(template: string, vars: TemplateVars): string {
  const html = resolveSections(template, vars)
    .replace(/<head[\s\S]*?<\/head>/i, "")
    .replace(/<div[^>]*display:none[^>]*>[\s\S]*?<\/div>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => `${label}: ${href}`)
    .replace(/<(br|\/div|\/p|\/tr|\/h1|\/table)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const v = vars[key];
      return v === undefined || v === null || v === false ? "" : String(v);
    })
    .replace(/&[#a-z0-9]+;/gi, (e) => ENTITIES[e] ?? e);
  return html
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function renderTemplate(template: string, vars: TemplateVars): { html: string; text: string } {
  return { html: fillHtml(template, vars), text: plainText(template, vars) };
}
