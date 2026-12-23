import { formatShortcut, isMacPlatform } from "@/utilities/shortcutLabel";

describe("formatShortcut", () => {
  it.each([
    ["Mod+Z", false, "Ctrl+Z"],
    ["Mod+Z", true, "Cmd+Z"],
    ["Mod+Shift+D", false, "Ctrl+Shift+D"],
    ["Mod+Shift+D", true, "Cmd+Shift+D"],
  ])("%s は macOS=%s のとき %s と表記する", (shortcut, isMac, expected) => {
    expect(formatShortcut(shortcut, isMac)).toBe(expected);
  });
});

describe("isMacPlatform", () => {
  it.each([
    ["MacIntel", true],
    ["iPad", true],
    ["Win32", false],
    ["Linux x86_64", false],
    ["", false],
  ])("platform=%s のとき %s", (platform, expected) => {
    expect(isMacPlatform(platform)).toBe(expected);
  });
});
