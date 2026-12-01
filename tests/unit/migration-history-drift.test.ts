import { describe, expect, it } from "vitest";
import { compareMigrationHistory } from "../../scripts/compare-migration-history.mjs";

describe("migration history comparison", () => {
  it("detects a differently versioned migration without claiming it was applied", () => {
    const result = compareMigrationHistory(
      ["20261113072051_supplier_receipt.sql", "20261114073608_stock_lots.sql"],
      [{ version: "20261113080232", name: "supplier_receipt" }]
    );
    expect(result.localOnly).toHaveLength(2);
    expect(result.remoteOnly).toHaveLength(1);
    expect(result.nameConflicts).toEqual([{
      name: "supplier_receipt", localVersion: "20261113072051", remoteVersion: "20261113080232"
    }]);
  });

  it("flags duplicate versions and changed names at the same version", () => {
    const result = compareMigrationHistory(
      ["20261113072051_first.sql", "20261113072051_second.sql"],
      [{ version: "20261113072051", name: "third" }]
    );
    expect(result.duplicateLocalVersions).toEqual(["20261113072051"]);
    expect(result.renamedVersions).toHaveLength(2);
  });

  it("accepts a matching migration history", () => {
    const result = compareMigrationHistory(
      ["20261113072051_supplier_receipt.sql"],
      [{ version: "20261113072051", name: "supplier_receipt" }]
    );
    expect(result.localOnly).toEqual([]);
    expect(result.remoteOnly).toEqual([]);
    expect(result.nameConflicts).toEqual([]);
  });
});
