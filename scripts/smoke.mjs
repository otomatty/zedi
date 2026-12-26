#!/usr/bin/env node
import assert from "node:assert/strict";
import zlib from "node:zlib";
import {
  addSessionCookies,
  launchBrowser,
  nextTotpCode,
  rememberAuthenticator,
  signInViaApi,
  startWorker,
  testIdpPassword,
  totpCodeNow,
} from "./lib/harness.mjs";

const PORT = 8789;
const BASE = `http://127.0.0.1:${PORT}`;
const OWNER = `owner-${Date.now()}@test.zedi-note.app`;
const GUEST = `guest-${Date.now()}@test.zedi-note.app`;
const STRANGER = `stranger-${Date.now()}@test.zedi-note.app`;
const TWO_DEVICES_USER = `two-devices-${Date.now()}@test.zedi-note.app`;
const DELETED_USER = `deleted-${Date.now()}@test.zedi-note.app`;
const PASSKEY_USER = `passkey-${Date.now()}@test.zedi-note.app`;
// WebAuthn does not accept an IP address as the relying party, so passkeys run on localhost.
const LOCALHOST = `http://localhost:${PORT}`;

async function openAccount(page) {
  const button = page.getByRole("button", { name: "アカウント", exact: true });
  await button.waitFor();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
}

const worker = await startWorker(PORT);
const browser = await launchBrowser();
const errors = [];
const check = (name, fn) =>
  fn().then(
    () => console.log(`ok   ${name}`),
    (error) => {
      console.log(`FAIL ${name}: ${error.message}`);
      process.exitCode = 1;
    },
  );
const apiFrom = (page, path, init) =>
  page.evaluate(
    async ([p, i]) => {
      const res = await fetch(p, i);
      return {
        status: res.status,
        body: res.status === 204 ? null : await res.json().catch(() => null),
      };
    },
    [path, init],
  );

try {
  const ownerContext = await browser.newContext();
  const page = await ownerContext.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  let pageUrl = "";

  await check("unauthenticated visit shows the sign-in page and the API answers 401", async () => {
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector("[data-testid=sign-in-test-idp]");
    assert.equal((await apiFrom(page, "/api/me")).status, 401);
  });

  await check("the root redirects a signed-out visitor to the sign-in page", async () => {
    await page.goto(`${BASE}/`);
    assert.equal(new URL(page.url()).pathname, "/notes");
    await page.waitForSelector("[data-testid=sign-in-test-idp]");
  });

  await check("the sign-in introduction grows a canvas scene from 900px", async () => {
    const viewport = page.viewportSize();
    try {
      await page.setViewportSize({ width: 900, height: 800 });
      await page.reload();
      const canvas = page.locator(".auth-network canvas");
      await canvas.waitFor();
      assert.equal(await canvas.count(), 1);
      assert.equal(await page.locator(".auth-network svg").count(), 0);
      const scenePixels = () =>
        canvas.evaluate((element) => {
          const ctx = element.getContext("2d");
          const paper = document.createElement("canvas").getContext("2d");
          if (!ctx || !paper || !element.width || !element.height) {
            throw new Error("The scene canvas has no drawable area");
          }
          paper.fillStyle = getComputedStyle(element).getPropertyValue("--paper").trim();
          paper.fillRect(0, 0, 1, 1);
          const baseline = paper.getImageData(0, 0, 1, 1).data;
          const pixels = ctx.getImageData(0, 0, element.width, element.height).data;
          let changed = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i + 3] === 255 &&
              (pixels[i] !== baseline[0] ||
                pixels[i + 1] !== baseline[1] ||
                pixels[i + 2] !== baseline[2])
            )
              changed++;
          }
          return changed;
        });
      await page.waitForTimeout(1000);
      const early = await scenePixels();
      assert.ok(early > 0, "the opening frame contains visible dots");
      // The scene fades out from 10 s of its 12 s cycle, so poll for the grown state
      // instead of sampling once at a fixed time (a slow run would catch the fade).
      let overview = early;
      for (let waited = 0; waited < 30000 && !(overview > early * 4); waited += 250) {
        await page.waitForTimeout(250);
        overview = await scenePixels();
      }
      assert.ok(overview > early * 4, `scene coverage grew from ${early} to ${overview} pixels`);
      assert.equal(await page.getByText(/書いたものが、/).count(), 0);
      assert.equal(await page.getByText(/2 つの鍵/).count(), 0);
      await page.setViewportSize({ width: 899, height: 800 });
      await page.locator(".auth-intro").waitFor({ state: "hidden" });
      assert.ok(await page.getByTestId("sign-in-test-idp").isVisible());
    } finally {
      await page.setViewportSize(viewport);
    }
  });

  const signInWithTestIdp = async () => {
    await page.click("[data-testid=sign-in-test-idp]");
    await page.waitForSelector("[data-testid=test-idp-email]");
    await page.fill("[data-testid=test-idp-email]", OWNER);
    await page.fill("[data-testid=test-idp-password]", testIdpPassword());
    await page.click("[data-testid=test-idp-submit]");
  };

  await check("test IdP sign-in through the UI asks for a second factor first", async () => {
    await signInWithTestIdp();
    // Passkeys need a host name, so on 127.0.0.1 only the authenticator app is offered.
    await page.waitForSelector("[data-testid=choose-totp]");
    assert.equal(await page.locator("[data-testid=choose-passkey]").count(), 0);
    await page.click("[data-testid=choose-totp]");
    await page.waitForSelector("[data-testid=totp-secret]");
    const qr = page.getByRole("img", { name: "認証アプリ用の QR コード" });
    assert.equal(await qr.count(), 1);
    assert.deepEqual(await apiFrom(page, "/api/me"), {
      status: 403,
      body: { error: "second_factor_required" },
    });
  });

  await check(
    "registering an authenticator app (after saving the recovery codes) opens the notes list",
    async () => {
      assert.equal(await page.locator("[data-testid=recovery-codes] li").count(), 10);
      assert.equal(await page.locator("[data-testid=totp-code-submit]").isDisabled(), true);
      await page.check("[data-testid=recovery-codes-saved]");
      const secret = await page.locator("[data-testid=totp-secret]").textContent();
      await page.fill("[data-testid=totp-code]", await totpCodeNow(secret));
      rememberAuthenticator(OWNER, secret);
      await page.click("[data-testid=totp-code-submit]");
      // No passkey is suggested on 127.0.0.1 (see above); the notes list opens.
      await openAccount(page);
      await page.waitForSelector("[data-testid=account-email]");
      assert.equal(await page.locator("[data-testid=account-email]").textContent(), OWNER);
      assert.match(await page.locator("[data-testid=page-count]").textContent(), /0 ページ/);
    },
  );

  await check("creating a page opens the editor connected to its Durable Object", async () => {
    await page.getByRole("button", { name: "新しいページ", exact: true }).click();
    await page.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
    await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    pageUrl = page.url();
  });

  await check("#tag, [[WikiLink]] and / commands work in the editor", async () => {
    await page.locator(".prose").click();
    await page.keyboard.type("スモーク検証用の本文 #zedi ");
    await page.keyboard.type("[[");
    await page.waitForSelector(".suggestion-popup .suggestion-option");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/h1");
    await page.waitForSelector(".suggestion-popup .suggestion-option");
    await page.keyboard.press("Enter");
    await page.keyboard.type("見出し");
    assert.equal(await page.locator(".prose span.tag").first().textContent(), "#zedi");
    assert.equal(await page.locator(".prose .wiki-chip").count(), 1);
    assert.equal(await page.locator(".prose h1").first().textContent(), "見出し");
  });

  // 1x1 の PNG をバイト列から作る(CRC と zlib は node:zlib で計算する)。
  const tinyPng = () => {
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type), data]);
      const out = Buffer.alloc(body.length + 8);
      out.writeUInt32BE(data.length, 0);
      body.copy(out, 4);
      out.writeUInt32BE(zlib.crc32(body), body.length + 4);
      return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1, 0);
    header.writeUInt32BE(1, 4);
    header.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", zlib.deflateSync(Buffer.from([0, 200, 80, 40]))),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  };
  let imageSrc = "";

  await check("an image inserted with / becomes the card thumbnail and stays private", async () => {
    await page.keyboard.press("Enter");
    await page.keyboard.type("/image");
    await page.waitForSelector(".suggestion-popup .suggestion-option");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "画像を挿入" });
    await dialog.waitFor();
    await dialog.locator('input[aria-label="画像ファイル"]').setInputFiles({
      name: "smoke.png",
      mimeType: "image/png",
      buffer: tinyPng(),
    });
    await dialog.getByRole("button", { name: "挿入", exact: true }).click();
    const image = page.locator('.prose img[src^="/api/images/"]');
    await image.waitFor({ timeout: 10_000 });
    imageSrc = await image.getAttribute("src");

    // The page projection to D1 is debounced, so poll the list for the thumbnail.
    let thumbnail = null;
    for (let waited = 0; waited < 15_000 && !thumbnail; waited += 1000) {
      await page.waitForTimeout(1000);
      const { body } = await apiFrom(page, "/api/me");
      const list = await apiFrom(page, `/api/notes/${body.defaultNoteId}/pages?limit=5`);
      thumbnail = list.body.items.find((item) => item.thumbnailUrl)?.thumbnailUrl ?? null;
    }
    assert.equal(thumbnail, imageSrc);
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector(`.z-card-thumbnail[src="${imageSrc}"]`);
    await page.goto(pageUrl);
    await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });

    const strangerContext = await browser.newContext();
    try {
      await addSessionCookies(strangerContext, BASE, await signInViaApi(BASE, STRANGER));
      assert.equal((await strangerContext.request.get(`${BASE}${imageSrc}`)).status(), 404);
    } finally {
      await strangerContext.close();
    }
    const anonymousContext = await browser.newContext();
    try {
      assert.equal((await anonymousContext.request.get(`${BASE}${imageSrc}`)).status(), 401);
    } finally {
      await anonymousContext.close();
    }
    assert.equal((await page.request.get(`${BASE}${imageSrc}`)).status(), 200);
  });

  await check("another tab of the same page sees the remote caret (shared carets)", async () => {
    const other = await ownerContext.newPage();
    await other.goto(pageUrl);
    await other.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    await other.locator(".prose h1").click();
    await other.keyboard.press("End");
    await page.waitForSelector(".prose .collaboration-carets__caret", { timeout: 5_000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    const create = page.getByRole("button", { name: "新しいページ", exact: true });
    assert.equal(await create.textContent(), "");
    const centers = await page.evaluate(
      (selector) =>
        Array.from(document.querySelectorAll(selector), (control) => {
          const { y, height } = control.getBoundingClientRect();
          return y + height / 2;
        }),
      ".z-app-header-actions > button, .z-app-header-actions .z-app-menu > button, .editor-actions > *",
    );
    assert.ok(centers.length >= 6);
    assert.ok(
      Math.max(...centers) - Math.min(...centers) < 2,
      "desktop header actions span multiple rows",
    );
    await other.close();
  });

  await check(
    "desktop header keeps the page name readable and shrinks the search first",
    async () => {
      await page.locator(".z-breadcrumb-title").waitFor();
      const widths = await page.evaluate(() => {
        const box = (selector) => {
          const el = document.querySelector(selector);
          return { client: el.clientWidth, scroll: el.scrollWidth, text: el.textContent };
        };
        return {
          title: box(".z-breadcrumb-title"),
          note: box(".z-breadcrumb-part:first-child a"),
          search: document.querySelector(".z-app-header > .z-search-trigger").clientWidth,
        };
      });
      assert.ok(
        widths.title.scroll <= widths.title.client,
        `page name is truncated: ${widths.title.text}`,
      );
      assert.ok(
        widths.note.scroll <= widths.note.client,
        `note name is truncated: ${widths.note.text}`,
      );
      assert.ok(widths.search >= 200, `search is ${widths.search}px wide`);
    },
  );

  await check(
    "edited text is projected to D1 and found by full-text search in the palette",
    async () => {
      await page.waitForTimeout(2_500); // PageRoom saves with a 2 s debounce
      await page.keyboard.press("Control+k");
      await page.getByRole("dialog", { name: "コマンドパレット" }).waitFor();
      await page.keyboard.type("スモーク検証");
      const results = page.getByRole("listbox", { name: "検索結果" }).locator(".palette-option");
      await results.first().waitFor();
      assert.equal(await results.count(), 1);
      const [resultsBox, previewBox] = await Promise.all(
        [".palette-results", ".palette-preview"].map((selector) =>
          page.locator(selector).boundingBox(),
        ),
      );
      assert.ok(
        resultsBox &&
          previewBox &&
          previewBox.x >= resultsBox.x + resultsBox.width &&
          Math.abs(previewBox.y - resultsBox.y) < 1,
        "the preview should sit to the right of the search results",
      );
      await page.keyboard.press("Escape");
    },
  );

  await check("the list loads more pages from D1 while scrolling (keyset pagination)", async () => {
    const seeded = await apiFrom(page, "/api/dev/seed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ count: 300 }),
    });
    assert.equal(seeded.body.inserted, 300);
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector(".z-card");
    assert.match(await page.locator("[data-testid=page-count]").textContent(), /301 ページ/);
    const listRequests = [];
    page.on("request", (r) => r.url().includes("/pages?limit=") && listRequests.push(r.url()));
    await page.locator("[data-testid=pages-sentinel]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.locator("[data-testid=pages-sentinel]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    assert.ok(listRequests.length >= 1, "expected follow-up page requests");
    assert.ok(listRequests.every((u) => u.includes("cursor=")));
  });

  await check("signed-in screens fit a 390px phone viewport", async () => {
    const phone = await ownerContext.newPage();
    await phone.setViewportSize({ width: 390, height: 800 });
    const assertFits = async () => {
      const overflow = await phone.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(
        overflow <= 0,
        `${new URL(phone.url()).pathname} scrolls sideways by ${overflow}px`,
      );
    };
    try {
      await phone.goto(`${BASE}/notes`);
      await phone.waitForSelector(".z-card");
      const grid = phone.locator(".z-card-grid");
      const columns = await grid.evaluate((el) =>
        getComputedStyle(el).gridTemplateColumns.split(" "),
      );
      assert.equal(columns.length, 2);
      const create = phone.getByRole("button", { name: "新しいページ", exact: true });
      assert.equal(await create.textContent(), "");
      const search = phone.getByRole("button", { name: /ページ・本文・コマンドを探す/ });
      const header = phone.getByRole("banner");
      const [createBox, searchBox, headerBox] = await Promise.all(
        [create, search, header].map((locator) => locator.boundingBox()),
      );
      assert.ok(searchBox.y >= createBox.y + createBox.height);
      assert.equal(searchBox.width, headerBox.width - 24);
      await assertFits();

      await phone.getByRole("button", { name: "移動先のメニュー" }).click();
      const menu = phone.getByRole("dialog", { name: "移動先" });
      await menu.waitFor();
      const menuBox = await menu.boundingBox();
      assert.equal(menuBox.x, 12);
      assert.equal(menuBox.width, 366);
      assert.ok(menuBox.y >= headerBox.y + headerBox.height);
      await phone.keyboard.press("Escape");
      await openAccount(phone);
      const account = phone.getByRole("dialog", { name: "アカウント" });
      await account.waitFor();
      assert.equal((await account.boundingBox()).width, 366);
      await assertFits();

      await phone.goto(pageUrl);
      await phone.waitForSelector(".ProseMirror");
      const editorWidth = await phone.locator(".ProseMirror").evaluate((el) => el.clientWidth);
      assert.ok(editorWidth >= 280, `editor is ${editorWidth}px wide at 390px`);
      await phone.locator('.prose img[src^="/api/images/"]').waitFor();
      await assertFits();

      await phone.getByRole("button", { name: "共有", exact: true }).click();
      const share = phone.getByRole("dialog", { name: /を共有$/ });
      await share.waitFor();
      const radios = share.getByRole("radio");
      await radios.first().waitFor();
      const selectedRadio = share.getByRole("radio", { checked: true });
      assert.equal(await radios.count(), 3);
      assert.equal(
        await selectedRadio.evaluate((radio) => getComputedStyle(radio).clipPath),
        "inset(50%)",
      );
      assert.equal(await share.locator(".share-visibility-check").count(), 1);
      await assertFits();
      await share.getByRole("button", { name: "完了" }).click();

      await phone.goto(`${BASE}/settings/security`);
      await phone.getByRole("heading", { name: "パスキー", exact: true }).waitFor();
      await assertFits();

      await phone.goto(`${BASE}/ai?strategy=md-blocks`);
      await phone.getByRole("heading", { name: "AI と書く", exact: true }).waitFor();
      await assertFits();

      await phone.goto(`${BASE}/n`);
      await phone.getByRole("heading", { name: "ノート", exact: true }).waitFor();
      await assertFits();
      await phone.getByRole("button", { name: /^新しいノート/ }).click();
      const created = phone.getByRole("dialog", { name: "新しいノート" });
      await created.waitFor();
      assert.ok((await created.boundingBox()).width <= 390);
      await assertFits();
    } finally {
      await phone.close();
    }
  });

  await check("the note cards stay inside the page body at a 320px viewport", async () => {
    const narrow = await ownerContext.newPage();
    try {
      await narrow.setViewportSize({ width: 320, height: 800 });
      await narrow.goto(`${BASE}/n`);
      await narrow.getByRole("heading", { name: "ノート", exact: true }).waitFor();
      const grid = narrow.getByRole("list", { name: "自分のノート" });
      await grid.waitFor();
      const body = await grid.boundingBox();
      const cards = await grid
        .locator(".note-card")
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().right));
      assert.ok(cards.length > 0, "expected at least one note card");
      for (const right of cards) {
        assert.ok(
          right <= body.x + body.width + 0.5,
          `a card ends at ${right}px, past the list edge ${body.x + body.width}px`,
        );
      }
      const overflow = await narrow.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(overflow <= 0, `the page overflows by ${overflow}px at 320px`);
    } finally {
      await narrow.close();
    }
  });

  await check("a note is created, renamed and deleted from the menu and the list", async () => {
    const notesPage = await ownerContext.newPage();
    try {
      await notesPage.goto(`${BASE}/notes`);
      await notesPage.getByRole("button", { name: "移動先のメニュー" }).click();
      await notesPage.getByRole("button", { name: "新しいノート" }).click();
      const create = notesPage.getByRole("dialog", { name: "新しいノート" });
      await create.getByRole("textbox", { name: "ノート名" }).fill("スモークノート");
      await create.getByRole("button", { name: "作成して開く" }).click();
      await notesPage.waitForURL(/\/n\/[0-9a-f-]{36}$/);
      await notesPage.locator(".header-note", { hasText: "スモークノート" }).waitFor();

      await notesPage.getByRole("button", { name: "移動先のメニュー" }).click();
      await notesPage.getByRole("link", { name: "すべてのノートを見る" }).click();
      await notesPage.waitForURL(`${BASE}/n`);
      await notesPage.getByRole("link", { name: /スモークノート/ }).waitFor();

      await notesPage.getByRole("button", { name: "スモークノートの操作" }).click();
      await notesPage.getByRole("menuitem", { name: "名前と色を変更" }).click();
      const rename = notesPage.getByRole("dialog", { name: "ノートの名前と色" });
      await rename.getByRole("textbox", { name: "ノート名" }).fill("スモーク改");
      await rename.getByRole("button", { name: "保存" }).click();
      await notesPage.getByRole("link", { name: /スモーク改/ }).waitFor();

      await notesPage.getByRole("button", { name: "スモーク改の操作" }).click();
      await notesPage.getByRole("menuitem", { name: /ノートを削除/ }).click();
      const confirm = notesPage.getByRole("dialog", { name: /を削除しますか/ });
      const remove = confirm.getByRole("button", { name: "削除する" });
      assert.equal(await remove.isDisabled(), true);
      await confirm.getByRole("textbox").fill("スモーク改");
      await remove.click();
      await notesPage.waitForURL(`${BASE}/notes`);
      await notesPage.goto(`${BASE}/n`);
      await notesPage.getByRole("heading", { name: "ノート", exact: true }).waitFor();
      await notesPage.getByRole("link", { name: /マイノート/ }).waitFor();
      assert.equal(await notesPage.getByRole("link", { name: /スモーク/ }).count(), 0);
    } finally {
      await notesPage.close();
    }
  });

  await check("another user gets 404 until shared, then sees the page read-only", async () => {
    const guestContext = await browser.newContext();
    await addSessionCookies(guestContext, BASE, await signInViaApi(BASE, GUEST));
    const guest = await guestContext.newPage();
    guest.on("pageerror", (e) => errors.push(e.message));
    await guest.goto(pageUrl);
    await guest.waitForSelector("text=ページが見つかりません。");

    const { body } = await apiFrom(page, "/api/me");
    const share = await apiFrom(page, `/api/notes/${body.defaultNoteId}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: GUEST, role: "viewer" }),
    });
    assert.equal(share.status, 204);

    await guest.goto(pageUrl);
    await guest.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    assert.match(await guest.locator("[data-testid=sync-status]").textContent(), /閲覧のみ/);
    assert.match(await guest.locator(".prose").textContent(), /スモーク検証用の本文/);
    assert.equal(await guest.locator(".prose").getAttribute("contenteditable"), "false");
    await guestContext.close();
  });

  await check("AI streaming works for a signed-in user", async () => {
    await page.goto(`${BASE}/ai?tokens=300&interval=1&strategy=blocks`);
    await page.click("[data-testid=ai-start]");
    await page.waitForFunction(() => window.__zediApp?.aiDone === true, null, { timeout: 30_000 });
    assert.equal(await page.evaluate(() => window.__zediApp.aiTokens), 300);
  });

  await check("streaming Markdown renders headings, lists, code and tables", async () => {
    await page.goto(`${BASE}/ai?tokens=600&interval=1&strategy=md-blocks`);
    await page.click("[data-testid=ai-start]");
    await page.waitForFunction(() => window.__zediApp?.aiDone === true, null, { timeout: 30_000 });
    const output = page.locator("[data-testid=ai-output]");
    for (const selector of ["h2", "ul li", "pre code.language-ts", "table th", "blockquote"]) {
      assert.ok((await output.locator(selector).count()) > 0, `missing ${selector}`);
    }
    assert.equal(await output.locator(".md-live").count(), 0);
  });

  await check("the service worker controls the app after the first visit", async () => {
    await page.goto(`${BASE}/notes`);
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, {
      timeout: 10_000,
    });
    // Visit the page and the list once online so their data is on the device.
    await page.goto(pageUrl);
    await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector(".z-card");
  });

  await check(
    "the root opens the notes list for a signed-in user (service worker in control)",
    async () => {
      await page.goto(`${BASE}/`);
      assert.equal(new URL(page.url()).pathname, "/notes");
      await page.waitForSelector(".z-card");
    },
  );

  let offlinePageUrl = "";
  await check("offline, the list and a visited page reopen from the device", async () => {
    await ownerContext.setOffline(true);
    await page.goto(`${BASE}/notes`);
    await page.waitForSelector("[data-testid=offline-banner]");
    await page.waitForSelector(".z-card");
    assert.match(await page.locator("[data-testid=page-count]").textContent(), /301 ページ/);
    await openAccount(page);
    assert.equal(
      await page.getByRole("button", { name: "サインアウト", exact: true }).isDisabled(),
      true,
    );
    await page.goto(pageUrl);
    await page.waitForFunction(
      () => document.querySelector(".prose")?.textContent.includes("スモーク検証用の本文"),
      null,
      { timeout: 10_000 },
    );
    assert.equal(
      await page.locator("[data-testid=sync-status]").getAttribute("data-status"),
      "local",
    );
  });

  await check(
    "offline, a new page can be written, is listed as unsynced and is searchable",
    async () => {
      await page.goto(`${BASE}/notes`);
      await page.getByRole("button", { name: "新しいページ", exact: true }).click();
      await page.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
      await page.waitForSelector("[data-status=local]");
      offlinePageUrl = page.url();
      await page.locator(".prose").click();
      await page.keyboard.type("オフラインで書いた本文");
      await page.waitForTimeout(300);
      await page.click("a.header-brand[href='/notes']");
      await page.waitForSelector(".z-card-marker-pending");
      assert.match(await page.locator("[data-testid=page-count]").textContent(), /302 ページ/);
      await page.keyboard.press("Control+k");
      await page.getByRole("dialog", { name: "コマンドパレット" }).waitFor();
      await page.keyboard.type("新しいページ");
      await page.waitForSelector(".palette-option");
      await page.keyboard.press("Escape");
    },
  );

  await check(
    "back online, the page is created and the offline text reaches the server",
    async () => {
      await ownerContext.setOffline(false);
      const id = offlinePageUrl.split("/").at(-1);
      await page.waitForFunction(
        async (pageId) => (await fetch(`/api/pages/${pageId}`)).status === 200,
        id,
        { polling: 250, timeout: 10_000 },
      );
      await page.waitForFunction(() => !document.querySelector(".z-card-marker-pending"));
      // Opening the page connects it; Y.js merges the local copy into the Durable Object.
      await page.goto(offlinePageUrl);
      await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });
      // A fresh browser has no local copy, so it can only see the text through the server.
      const fresh = await browser.newContext();
      await fresh.addCookies(await ownerContext.cookies());
      const other = await fresh.newPage();
      await other.goto(offlinePageUrl);
      await other.waitForSelector("[data-status=synced]", { timeout: 10_000 });
      await other.waitForFunction(
        () => document.querySelector(".prose")?.textContent.includes("オフラインで書いた本文"),
        null,
        { timeout: 10_000 },
      );
      await fresh.close();
    },
  );

  await check("a WikiLink after Japanese text creates and opens a new page", async () => {
    await page.goto(pageUrl);
    await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    await page.locator(".prose").click();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    const title = "WikiLinkから作ったページ";
    await page.keyboard.type(`これは[[${title}`);
    await page.getByRole("option", { name: `「${title}」というページを作る` }).click();
    assert.equal(page.url(), pageUrl);
    const link = page.locator(".prose a.wiki-chip").filter({ hasText: title });
    await link.waitFor();
    assert.ok((await page.locator(".prose").textContent()).includes(`これは${title}`));
    const href = await link.getAttribute("href");
    assert.match(href, /^\/notes\/[0-9a-f-]{36}$/);
    await page.waitForFunction(
      async (path) => (await fetch(path)).status === 200,
      `/api/pages/${href.split("/").at(-1)}`,
      { polling: 250, timeout: 10_000 },
    );
    await link.click();
    await page.waitForURL(new URL(href, BASE).href);
    assert.equal(await page.getByRole("textbox", { name: "ページのタイトル" }).inputValue(), title);
    await page.locator(".prose[contenteditable=true]").waitFor();
  });

  await check("sign-out returns to the sign-in page and revokes API access", async () => {
    await page.goto(`${BASE}/notes`);
    await openAccount(page);
    await page.getByRole("button", { name: "サインアウト", exact: true }).click();
    await page.waitForSelector("[data-testid=sign-in-test-idp]");
    assert.equal((await apiFrom(page, "/api/me")).status, 401);
  });

  await check("sign-out removes cached API data and local page copies", async () => {
    const left = await page.evaluate(async () => ({
      caches: (await caches.keys()).filter((n) => n.startsWith("zedi-api-")),
      databases: (await indexedDB.databases())
        .map((db) => db.name)
        .filter((n) => n?.startsWith("zedi:page:")),
    }));
    assert.deepEqual(left, { caches: [], databases: [] });
  });

  await check("signing in again asks for the authenticator app's code", async () => {
    // 共有リンクのように、サインインしないまま開いた URL がサインイン後にも開く。
    await page.goto(pageUrl);
    await page.waitForSelector("[data-testid=sign-in-test-idp]");
    await signInWithTestIdp();
    await page.waitForSelector("[data-testid=totp-code]");
    assert.equal(await page.locator("[data-testid=totp-secret]").count(), 0);
    await page.fill("[data-testid=totp-code]", await nextTotpCode(OWNER));
    await page.click("[data-testid=totp-code-submit]");
    await page.waitForSelector("[data-status=synced]", { timeout: 10_000 });
    assert.equal(page.url(), pageUrl);
    await openAccount(page);
    await page.waitForSelector("[data-testid=account-email]");
    assert.equal(await page.locator("[data-testid=account-email]").textContent(), OWNER);
  });

  // The passkey user's browser, shared by the next two checks.
  const passkeyContext = await browser.newContext();
  try {
    const passkeyPage = await passkeyContext.newPage();
    passkeyPage.on("pageerror", (e) => errors.push(e.message));
    const cdp = await passkeyContext.newCDPSession(passkeyPage);
    const signInHere = async () => {
      await passkeyPage.click("[data-testid=sign-in-test-idp]");
      await passkeyPage.fill("[data-testid=test-idp-email]", PASSKEY_USER);
      await passkeyPage.fill("[data-testid=test-idp-password]", testIdpPassword());
      await passkeyPage.click("[data-testid=test-idp-submit]");
    };
    const signOutHere = async () => {
      await openAccount(passkeyPage);
      await passkeyPage.getByRole("button", { name: "サインアウト", exact: true }).click();
      await passkeyPage.waitForSelector("[data-testid=sign-in-test-idp]");
    };

    await check("a passkey is registered first, then used to sign in again", async () => {
      await cdp.send("WebAuthn.enable");
      const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      });
      await passkeyPage.goto(`${LOCALHOST}/notes`);
      await signInHere();
      await passkeyPage.click("[data-testid=choose-passkey]");
      await passkeyPage.waitForSelector("[data-testid=recovery-codes]");
      assert.equal(await passkeyPage.locator("[data-testid=recovery-codes] li").count(), 10);
      assert.equal(await passkeyPage.locator("[data-testid=passkey-register]").isDisabled(), true);
      await passkeyPage.check("[data-testid=recovery-codes-saved]");
      await passkeyPage.click("[data-testid=passkey-register]");
      // The authenticator app is suggested next; it can wait.
      await passkeyPage.click("[data-testid=suggest-later]");
      await openAccount(passkeyPage);
      await passkeyPage.waitForSelector("[data-testid=account-email]");
      const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
      assert.equal(credentials.length, 1);
      assert.equal(credentials[0].rpId, "localhost");

      await signOutHere();
      await signInHere();
      await passkeyPage.click("[data-testid=passkey-verify]");
      await openAccount(passkeyPage);
      await passkeyPage.waitForSelector("[data-testid=account-email]");
      assert.equal(
        await passkeyPage.locator("[data-testid=account-email]").textContent(),
        PASSKEY_USER,
      );
    });

    await check(
      "the security page adds an app, then removes the passkey, and makes new recovery codes",
      async () => {
        // Just signed in with the passkey, so changes are allowed without checking again.
        await passkeyPage.getByRole("link", { name: "セキュリティ" }).click();
        const passkeys = passkeyPage.getByRole("list", { name: "登録したパスキー" });
        await passkeys.waitFor();
        assert.equal(new URL(passkeyPage.url()).pathname, "/settings/security");
        assert.equal(await passkeys.locator("li").count(), 1);
        // The only method cannot go.
        assert.equal(await passkeys.getByRole("button").isDisabled(), true);

        await passkeyPage.getByRole("button", { name: "認証アプリを登録" }).click();
        const secret = await passkeyPage.locator("[data-testid=totp-secret]").textContent();
        const step = Math.floor(Date.now() / 30_000);
        await passkeyPage.fill("[data-testid=totp-code]", await totpCodeNow(secret));
        await passkeyPage.click("[data-testid=totp-code-submit]");
        await passkeyPage.getByText("認証アプリ: 登録済み").waitFor();
        rememberAuthenticator(PASSKEY_USER, secret, step);

        await passkeys.getByRole("button").click();
        await passkeyPage.getByRole("button", { name: "削除する" }).click();
        await passkeyPage.getByText("パスキーは登録されていません").waitFor();

        // New codes are shown first and only replace the old ones once saved and switched to.
        await passkeyPage.getByRole("button", { name: "復旧用コードを作り直す" }).click();
        await passkeyPage.waitForSelector("[data-testid=new-recovery-codes] li");
        assert.equal(await passkeyPage.locator("[data-testid=new-recovery-codes] li").count(), 10);
        const switchTo = passkeyPage.getByRole("button", { name: "このコードに切り替える" });
        assert.equal(await switchTo.isDisabled(), true);
        await passkeyPage.check("[data-testid=new-recovery-codes-saved]");
        await switchTo.click();
        await passkeyPage.getByText("前のコードは使えなくなりました").waitFor();
        await passkeyPage.getByText("残り 10 個").waitFor();

        // Without the passkey, the next sign-in asks for the app's code.
        await signOutHere();
        await signInHere();
        await passkeyPage.waitForSelector("[data-testid=totp-code]");
        assert.equal(await passkeyPage.locator("[data-testid=passkey-verify]").count(), 0);
        await passkeyPage.fill("[data-testid=totp-code]", await nextTotpCode(PASSKEY_USER));
        await passkeyPage.click("[data-testid=totp-code-submit]");
        await openAccount(passkeyPage);
        await passkeyPage.waitForSelector("[data-testid=account-email]");
      },
    );
  } finally {
    await passkeyContext.close();
  }

  await check(
    "deleting the account asks for the address, signs out and the old session is gone",
    async () => {
      const context = await browser.newContext();
      try {
        const cookie = await signInViaApi(BASE, DELETED_USER);
        await addSessionCookies(context, BASE, cookie);
        const deleting = await context.newPage();
        await deleting.goto(`${BASE}/settings/security`);
        await deleting.getByRole("button", { name: "アカウントを削除" }).click();
        const dialog = deleting.getByRole("dialog");
        const submit = dialog.getByRole("button", { name: "アカウントを削除する" });
        await dialog.getByRole("textbox").waitFor();
        assert.equal(await submit.isDisabled(), true);
        await dialog.getByRole("textbox").fill(DELETED_USER);
        assert.equal(await submit.isDisabled(), false);
        await submit.click();
        await deleting.waitForSelector("[data-testid=sign-in-test-idp]");
        await deleting
          .getByText("アカウントを削除しました。ご利用ありがとうございました。")
          .waitFor();
        // 5 分の Cookie キャッシュ(session_data)は他の端末では効き続ける(#1176)ので、キャッシュを除いて確かめる。
        const tokenOnly = cookie
          .split("; ")
          .filter((pair) => !pair.includes("session_data"))
          .join("; ");
        const replay = await fetch(`${BASE}/api/notes`, { headers: { cookie: tokenOnly } });
        assert.equal(replay.status, 401);
      } finally {
        await context.close();
      }
    },
  );

  await check(
    "signing out the other devices sends an open editor back to sign-in and keeps this one",
    async () => {
      const contextA = await browser.newContext();
      const contextB = await browser.newContext();
      try {
        await addSessionCookies(contextA, BASE, await signInViaApi(BASE, TWO_DEVICES_USER));
        await addSessionCookies(contextB, BASE, await signInViaApi(BASE, TWO_DEVICES_USER));
        const here = await contextA.newPage();
        const there = await contextB.newPage();
        here.on("pageerror", (e) => errors.push(e.message));
        there.on("pageerror", (e) => errors.push(e.message));

        await there.goto(`${BASE}/notes`);
        await there.getByRole("button", { name: "新しいページ", exact: true }).click();
        await there.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
        await there.waitForSelector("[data-status=synced]", { timeout: 10_000 });

        await here.goto(`${BASE}/settings/security`);
        await here.getByRole("button", { name: "ほかの端末からサインアウト" }).click();
        await here.getByRole("button", { name: "サインアウトする" }).click();
        await here.getByText("ほかの端末からサインアウトしました。").waitFor();

        // The room re-checks sessions every 30 seconds.
        await there.waitForSelector("[data-testid=sign-in-test-idp]", { timeout: 60_000 });
        await there
          .getByText("サインインが終わりました。もう一度サインインしてください。")
          .waitFor();

        assert.equal((await apiFrom(here, "/api/me")).status, 200);
        await here.reload();
        await here.getByText("セキュリティ").first().waitFor();
      } finally {
        await contextA.close();
        await contextB.close();
      }
    },
  );

  await check("no uncaught page errors", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
  worker.kill();
}
