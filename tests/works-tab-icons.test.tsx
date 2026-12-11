import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { worksTabIcons } from "@/features/works/works-tab-icons";

it("renders every Works tab icon with the installed icon set", () => {
  for (const [name, Icon] of Object.entries(worksTabIcons)) {
    expect(renderToStaticMarkup(<Icon />), name).toMatch(/<svg\b[^>]*>\s*<\w+/);
  }
});
