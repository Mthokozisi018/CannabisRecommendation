import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { assertSupabaseEnvironmentIdentity, greenChoiceEnvironment, validateProductionEnvironment } from "@/lib/environment";

describe("Vercel environment identity", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("allows staging on its designated Vercel project production target", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GREENCHOICE_ENV", "staging");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_staging_test");
    vi.stubEnv("STAGING_VERCEL_PROJECT_ID", "prj_staging_test");
    expect(greenChoiceEnvironment()).toBe("staging");
  });

  it("rejects staging identity on any other production target", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GREENCHOICE_ENV", "staging");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_production_test");
    vi.stubEnv("STAGING_VERCEL_PROJECT_ID", "prj_staging_test");
    expect(() => greenChoiceEnvironment()).toThrow(/designated staging project/);
  });

  it("rejects demo identity on the production Vercel project", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GREENCHOICE_ENV", "demo");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_production_test");
    vi.stubEnv("DEMO_VERCEL_PROJECT_ID", "prj_demo_test");
    expect(() => greenChoiceEnvironment()).toThrow(/designated Vercel project/);
  });

  it.each(["production_ref", "staging_ref"])("rejects demo database pointing at %s", (ref) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GREENCHOICE_ENV", "demo");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_demo_test");
    vi.stubEnv("DEMO_VERCEL_PROJECT_ID", "prj_demo_test");
    vi.stubEnv("EXPECTED_SUPABASE_PROJECT_REF", ref);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `https://${ref}.supabase.co`);
    vi.stubEnv("PRODUCTION_SUPABASE_PROJECT_REF", "production_ref");
    vi.stubEnv("STAGING_SUPABASE_PROJECT_REF", "staging_ref");
    expect(() => assertSupabaseEnvironmentIdentity()).toThrow(/isolated from production and staging/);
  });

  it("keeps an isolated demo deployment disabled until visitor isolation is implemented", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("GREENCHOICE_ENV", "demo");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_demo_test");
    vi.stubEnv("DEMO_VERCEL_PROJECT_ID", "prj_demo_test");
    vi.stubEnv("EXPECTED_SUPABASE_PROJECT_REF", "demo_ref");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://demo_ref.supabase.co");
    vi.stubEnv("PRODUCTION_SUPABASE_PROJECT_REF", "production_ref");
    vi.stubEnv("STAGING_SUPABASE_PROJECT_REF", "staging_ref");
    expect(() => validateProductionEnvironment()).toThrow(/Public demo runtime is disabled/);
  });
});
