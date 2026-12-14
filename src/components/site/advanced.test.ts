import { describe, expect, it } from "vitest";
import { advancedStyle, scheduledOn, scopeCss } from "./storefront";
import { SECTIONS } from "@/lib/site/schema";

describe("section Advanced settings", () => {
  it("every section has the Advanced group and Custom CSS", () => {
    for (const d of Object.values(SECTIONS)) {
      expect(d.fields.some((f) => f.id === "adv_desktop")).toBe(true);
      expect(d.fields.at(-1)?.type).toBe("css");
    }
  });
  it("schedules by date", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    expect(scheduledOn({}, now)).toBe(true);
    expect(scheduledOn({ adv_show_from: "2026-12-20" }, now)).toBe(false);
    expect(scheduledOn({ adv_show_until: "2026-12-14" }, now)).toBe(false);
    expect(scheduledOn({ adv_show_from: "2026-12-01", adv_show_until: "2026-12-31" }, now)).toBe(true);
    expect(scheduledOn({ adv_show_from: "soon" }, now)).toBe(true);
  });
  it("builds wrapper styles", () => {
    const s = advancedStyle({ adv_width: "Narrow", adv_radius: 24, adv_border: "Top", adv_margin_top: 16 }, ["#fff", "#000"]) as Record<string, unknown>;
    expect(s["--page-width"]).toBe("760px");
    expect(s.borderRadius).toBe(24);
    expect(s.marginTop).toBe(16);
    expect(String(s.borderTop)).toContain("1px solid");
  });
  it("scopes custom CSS to the section", () => {
    expect(scopeCss("color: red", "#s-1")).toBe("#s-1{color: red}");
    expect(scopeCss("h2, p { color: red }", "#s-1")).toContain("#s-1 h2, #s-1 p");
  });
});
