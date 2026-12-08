import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORKER_ROUTES } from "./workerRoutes";

const appRoot = join(import.meta.dirname, "../..");

/** コメントは各自の行に書かれている前提。 */
function readWranglerConfig(file = "wrangler.jsonc"): Record<string, unknown> {
  const text = readFileSync(join(appRoot, file), "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text) as Record<string, unknown>;
}

describe("development mode in the Worker config", () => {
  it("is not switched on by the deployable wrangler config", () => {
    // 開発モードは、サインインした誰もが大量のページを一括投入できる入口を開くため、
    // デプロイされる設定では有効にしない。
    // Development mode lets any signed-in user insert pages in bulk, so a deployed config must
    // never turn it on.
    const config = readWranglerConfig();
    const envs = Object.values((config.env ?? {}) as Record<string, Record<string, unknown>>);
    for (const scope of [config, ...envs]) {
      const vars = (scope.vars ?? {}) as Record<string, unknown>;
      expect(vars.ENVIRONMENT).not.toBe("development");
    }
  });

  it("leaves the test IdP out of production", () => {
    // テスト用 IdP は本物の Google を通さずにアカウントを作れるので、本番に入れてはいけない。
    // The test IdP mints accounts without Google, so production must never be able to reach it.
    const config = readWranglerConfig();
    const production = ((config.env ?? {}) as Record<string, Record<string, unknown>>).production;
    expect(production).toBeDefined();
    expect(production?.services).toEqual([]);
    expect(JSON.stringify(production)).not.toContain("TEST_IDP");
    expect((production?.vars ?? {}) as Record<string, unknown>).not.toHaveProperty("ENVIRONMENT");
  });

  it("is switched on for local runs through .dev.vars", () => {
    const example = readFileSync(join(appRoot, ".dev.vars.example"), "utf8");
    expect(example).toMatch(/^ENVIRONMENT=development$/m);
  });
});

describe("deployment environments in the Worker config", () => {
  it("runs the purge job every five minutes, inherited by every environment", () => {
    // triggers は継承される設定なので、環境ごとに書き直さない(書くと食い違いの元になる)。
    const config = readWranglerConfig();
    expect(config.triggers).toEqual({ crons: ["*/5 * * * *"] });
    for (const scope of Object.values(config.env as Record<string, Record<string, unknown>>)) {
      expect(scope).not.toHaveProperty("triggers");
    }
  });

  it("keeps the Worker route list in sync with Wrangler", () => {
    const { assets } = readWranglerConfig();
    expect(assets).toMatchObject({ run_worker_first: WORKER_ROUTES });
  });

  it("requires the gate before serving any staging assets", () => {
    const config = readWranglerConfig();
    const { staging } = config.env as Record<string, Record<string, unknown>>;
    expect(staging).toMatchObject({
      vars: { STAGING_GATE: "required" },
      assets: {
        directory: "./dist/client",
        binding: "ASSETS",
        not_found_handling: "single-page-application",
        run_worker_first: true,
      },
    });
  });

  it("keeps the gate flag staging-only and the secret out of Wrangler config", () => {
    const config = readWranglerConfig();
    const { production } = config.env as Record<string, Record<string, unknown>>;
    expect(config.vars ?? {}).not.toHaveProperty("STAGING_GATE");
    expect(production?.vars ?? {}).not.toHaveProperty("STAGING_GATE");
    expect(readFileSync(join(appRoot, "wrangler.jsonc"), "utf8")).not.toContain(
      "STAGING_GATE_SECRET",
    );
  });

  it("isolates staging and production and keeps their default URLs disabled", () => {
    // ステージングのデプロイが本番の Worker やデータに影響しないよう、リソースを分離する。
    // 同じマイグレーションを使い、独自ドメインとアクセス制御を設定するまで既定 URL を無効にする。
    // Use separate resources so staging deploys cannot affect the production Worker or data.
    // Share migrations and keep default URLs disabled until custom domains and access controls are set up.
    const config = readWranglerConfig();
    const envs = (config.env ?? {}) as Record<string, Record<string, unknown>>;
    const { production, staging } = envs;

    const workerNames = [config.name, production?.name, staging?.name];
    const databaseIds = [];
    const databaseNames = [];

    for (const name of ["production", "staging"]) {
      const env = envs[name];
      assert.ok(env, `Missing env.${name}`);
      expect(env.workers_dev).toBe(false);
      expect(env.preview_urls).toBe(false);

      const databases = (env.d1_databases ?? []) as Record<string, unknown>[];
      const bindings = databases.filter((database) => database.binding === "DB");
      expect(bindings).toHaveLength(1);
      const [database] = bindings;
      assert.ok(database, `Missing DB binding in env.${name}`);
      expect(database.database_id).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
      expect(database.database_id).not.toBe("00000000-0000-0000-0000-000000000000");
      expect(database.database_name).toMatch(/\S/);
      expect(database.migrations_dir).toBe("migrations");
      databaseIds.push(String(database.database_id).toLowerCase());
      databaseNames.push(database.database_name);
    }

    for (const name of workerNames) expect(name).toMatch(/\S/);
    expect(new Set(workerNames).size).toBe(3);
    expect(new Set(databaseIds).size).toBe(2);
    expect(new Set(databaseNames).size).toBe(2);
  });

  it("binds an image bucket named IMAGES in every environment, each to its own bucket", () => {
    // 画像の置き場は環境ごとに分ける(staging の操作で本番の画像を消さないため)。
    const config = readWranglerConfig();
    const envs = (config.env ?? {}) as Record<string, Record<string, unknown>>;
    const names = [config, envs.production, envs.staging].map((scope) => {
      const buckets = (scope?.r2_buckets ?? []) as Record<string, unknown>[];
      const images = buckets.filter((bucket) => bucket.binding === "IMAGES");
      expect(images).toHaveLength(1);
      return images[0]?.bucket_name;
    });
    expect(names).toEqual(["zedi-images-local", "zedi-images", "zedi-images-staging"]);
  });

  it("publishes each public hostname on its own Worker", () => {
    // 公開ホストは環境ごとの Worker に付ける。preview.zedi-note.app はプレビュー専用で、
    // ステージング本体のルートにはしない。
    // Each public hostname belongs to one environment's Worker. preview.zedi-note.app is for
    // preview deployments only, so it is not a route of the staging Worker itself.
    const config = readWranglerConfig();
    const envs = (config.env ?? {}) as Record<string, Record<string, unknown>>;

    expect(envs.production?.routes).toEqual([
      {
        pattern: "zedi-note.app",
        custom_domain: true,
        enabled: true,
        previews_enabled: false,
      },
    ]);
    expect(envs.staging?.routes).toEqual([
      {
        pattern: "staging.zedi-note.app",
        custom_domain: true,
        enabled: true,
        previews_enabled: false,
      },
      {
        pattern: "preview.zedi-note.app",
        custom_domain: true,
        enabled: false,
        previews_enabled: true,
      },
    ]);
  });
});

describe("the test IdP Worker config", () => {
  it("gives the test IdP no public URL or route", () => {
    // テスト用 IdP のトークンとユーザー情報の窓口は、アプリの TEST_IDP バインディングからだけ呼べる前提。
    // 認可コードを期限まで再交換できても安全なのは、この窓口が外から届かないことに頼っている。
    // The token and userinfo endpoints must be reachable only over the app's TEST_IDP binding:
    // re-exchanging a code before it expires is safe only because nobody else can reach them.
    const config = readWranglerConfig("wrangler.test-idp.jsonc");
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    const envs = Object.values((config.env ?? {}) as Record<string, Record<string, unknown>>);
    for (const scope of [config, ...envs]) {
      expect(scope.workers_dev ?? false).toBe(false);
      expect(scope.preview_urls ?? false).toBe(false);
      expect(scope).not.toHaveProperty("route");
      expect(scope).not.toHaveProperty("routes");
    }
  });
});
