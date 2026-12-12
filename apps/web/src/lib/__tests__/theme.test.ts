import { applyTheme, resolveTheme, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "../theme";

describe("[DRK-01] Theme preference", () => {
  it("resolves the stored preference to light or dark", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme(null, true)).toBe("light");
  });

  describe("in the browser", () => {
    const root = document.documentElement;
    const mockSystemDark = (matches: boolean) => {
      window.matchMedia = jest.fn().mockReturnValue({ matches });
    };
    const runInitScript = () => new Function(THEME_INIT_SCRIPT)();

    beforeEach(() => {
      root.className = "";
      localStorage.clear();
      mockSystemDark(false);
    });

    it("head script adds dark for a stored 'dark' preference", () => {
      localStorage.setItem(THEME_STORAGE_KEY, "dark");
      runInitScript();
      expect(root.classList.contains("dark")).toBe(true);
    });

    it("head script follows the device for 'system'", () => {
      localStorage.setItem(THEME_STORAGE_KEY, "system");
      mockSystemDark(true);
      runInitScript();
      expect(root.classList.contains("dark")).toBe(true);
    });

    it("head script keeps light for a stored 'light' preference", () => {
      localStorage.setItem(THEME_STORAGE_KEY, "light");
      mockSystemDark(true);
      runInitScript();
      expect(root.classList.contains("dark")).toBe(false);
    });

    it("applyTheme toggles the class and stores the preference", () => {
      applyTheme("dark");
      expect(root.classList.contains("dark")).toBe(true);
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

      applyTheme("light");
      expect(root.classList.contains("dark")).toBe(false);
    });
  });
});
