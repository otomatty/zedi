import { describe, expect, it } from "vitest";
import { signInReturnPath } from "./returnPath";

describe("signInReturnPath", () => {
  it.each([
    ["/notes/abc", "", "/notes/abc"],
    ["/n", "", "/n"],
    ["/n/note-1", "", "/n/note-1"],
    ["/notes", "?x=1", "/notes?x=1"],
    ["/notes/abc", "?a=1&b=2", "/notes/abc?a=1&b=2"],
    ["/settings/security", "", "/settings/security"],
  ])("keeps the app route %s%s", (pathname, search, expected) => {
    expect(signInReturnPath(pathname, search)).toBe(expected);
  });

  it.each([
    ["/", ""],
    ["/", "?x=1"],
    ["/unknown", ""],
    ["/notes/a/b", ""],
    ["//evil.example", ""],
    ["/\\evil.example", ""],
    ["https://evil.example", ""],
    ["javascript:alert(1)", ""],
    ["", ""],
    ["/notes/a\nb", ""],
    ["/notes/a\\b", ""],
    ["/notes", "?x=\r\nSet-Cookie:a"],
    ["/notes", "?x=a\\b"],
  ])("falls back to /notes for %j %j", (pathname, search) => {
    expect(signInReturnPath(pathname, search)).toBe("/notes");
  });
});
