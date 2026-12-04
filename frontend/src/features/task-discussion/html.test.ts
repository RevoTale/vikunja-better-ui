import { describe, expect, it, vi } from "vitest";
import { cleanComment, hasUnsupportedContent, safeLink } from "./html";

vi.mock("dompurify", () => ({ default: { sanitize: () => null } }));

it("keeps an existing draft read-only when the sanitizer cannot produce a fragment", () => {
  expect(hasUnsupportedContent("<p>Existing description</p>")).toBe(true);
  expect(hasUnsupportedContent("")).toBe(false);
  expect(cleanComment("<p>Existing description</p>")).toBe("");
});

describe("discussion links", () => {
  it.each([
    "https://example.com/a",
    "http://example.com",
    "mailto:person@example.com",
    "/tasks/2",
    "/tasks/2/discussion#comment-3",
  ])("allows %s", (url) => {
    expect(safeLink(url)).toBe(true);
  });
  it.each([
    "javascript:alert(1)",
    "data:text/html,hello",
    "//example.com",
    "/logout",
    "/tasks/2/../../logout",
    "/tasks/2\\evil",
    "file:///etc/passwd",
    "vbscript:test",
  ])("rejects %s", (url) => {
    expect(safeLink(url)).toBe(false);
  });
});
