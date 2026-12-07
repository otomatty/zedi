import { test as base, expect, Page } from "@playwright/test";
import { MOCK_USER_ID } from "../src/components/auth/MockAuthProvider";

/** サインイン済みの E2E ユーザーが /onboarding へ飛ばされず /home に留まるようにする。 */
const E2E_DEFAULT_ONBOARDING = {
  hasCompletedSetupWizard: true,
};

/** `src/lib/onboardingState.ts` のキーと一致させる。 */
const E2E_ONBOARDING_CACHE_KEY = `zedi-onboarding-cache:${MOCK_USER_ID}`;

const helpers = {
  async goToHome(page: Page): Promise<void> {
    await page.goto("/home");
    await page.waitForLoadState("networkidle");
  },

  /** Issue #889 Phase 3 で `/pages/:id` を撤去したため、作成後は必ず `/notes/:noteId/:pageId` に遷移する。 */
  async createNewPage(page: Page): Promise<{ noteId: string; pageId: string }> {
    await page.goto("/home");
    await page.waitForLoadState("networkidle");

    // ホーム右下の FAB を開き、新規作成メニューを起動する。
    // Open the home FAB and pick the "新規作成" action to create a blank page.
    await page.locator('[data-testid="home-fab"]').click();
    await page.getByRole("button", { name: "新規作成" }).click();

    // 作成後の遷移先は常に `/notes/:noteId/:pageId`（Issue #889 Phase 3）。
    // 旧 `/pages/:id` に着地した場合はリグレッションとして失敗させる。
    // After Issue #889 Phase 3 the post-create URL is always
    // `/notes/:noteId/:pageId`. Reject the legacy `/pages/:id` shape so a
    // regression surfaces immediately instead of silently passing.
    await page.waitForURL((url) => /^\/notes\/[^/]+\/[^/]+$/.test(url.pathname), {
      timeout: 15000,
    });

    const { pathname } = new URL(page.url());
    const match = pathname.match(/^\/notes\/([^/]+)\/([^/]+)$/);
    if (!match) {
      throw new Error(`Failed to extract note/page IDs from URL: ${page.url()}`);
    }

    return { noteId: match[1], pageId: match[2] };
  },

  async waitForEditor(page: Page): Promise<void> {
    await expect(page.locator(".tiptap")).toBeVisible({ timeout: 10000 });
  },

  async typeInEditor(page: Page, text: string): Promise<void> {
    const editor = page.locator(".tiptap");
    await editor.click();
    await editor.pressSequentially(text, { delay: 50 });
  },

  async getEditorContent(page: Page): Promise<string> {
    const editor = page.locator(".tiptap");
    return (await editor.textContent()) ?? "";
  },
};

/** オンボーディングを済ませた状態にして、モックのサインイン済みユーザーで Home(FAB、グリッド)が描画されるようにする。 */
export const test = base.extend<{ helpers: typeof helpers }>({
  page: async ({ page }, continueFixture) => {
    await page.addInitScript(
      ({ key, onboarding }) => {
        localStorage.setItem(key, JSON.stringify(onboarding));
      },
      { key: E2E_ONBOARDING_CACHE_KEY, onboarding: E2E_DEFAULT_ONBOARDING },
    );
    await continueFixture(page);
  },
  /** Playwright の分割代入の要件を満たすためだけに `page` に依存する(空の `{}` は不可)。 */
  helpers: async ({ page: _page }, continueFixture) => {
    void _page;
    await continueFixture(helpers);
  },
});

export { expect };
