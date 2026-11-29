import { describe, expect, it } from "vitest";

import {
  BUILDER_CODE_PATTERN,
  BuilderAttributionError,
  ERC8021_MARKER,
  decodeSuffix,
  encodeBuilderProof,
  encodeBuilderSuffix,
} from "../src/index.js";

const EXPECTED_SUFFIX = "62635f63347a716f656f760b0080218021802180218021802180218021";

describe("ERC-8021 builder attribution", () => {
  it("matches the documented test vector exactly", () => {
    expect(encodeBuilderSuffix("bc_c4zqoeov")).toBe(EXPECTED_SUFFIX);
    expect(EXPECTED_SUFFIX.endsWith(ERC8021_MARKER)).toBe(true);
  });

  it("round-trips the builder code through the decoder", () => {
    const decoded = decodeSuffix(encodeBuilderSuffix("bc_c4zqoeov"));
    expect(decoded.builderCode).toBe("bc_c4zqoeov");
    expect(decoded.codeBytes).toBe(11);
    expect(decodeSuffix(`0x${EXPECTED_SUFFIX}`).builderCode).toBe("bc_c4zqoeov");
  });

  it("prefixes an application proof without altering the suffix", () => {
    const proof = "APP_PROOF_V1|kyrox";
    const expectedProofHex = Buffer.from(proof, "utf8").toString("hex");
    expect(encodeBuilderProof(expectedProofHex, "bc_c4zqoeov")).toBe(
      `0x${expectedProofHex}${EXPECTED_SUFFIX}`,
    );
  });

  it("accepts an already-hex proof payload", () => {
    expect(encodeBuilderProof("0xdeadbeef", "bc_test_1")).toBe(
      `0xdeadbeef${encodeBuilderSuffix("bc_test_1")}`,
    );
  });

  it("rejects malformed builder codes", () => {
    expect(BUILDER_CODE_PATTERN.test("bc_c4zqoeov")).toBe(true);
    for (const invalid of ["c4zqoeov", "bc-", "bc_", "bc_x y", "bc_x!"]) {
      expect(() => encodeBuilderSuffix(invalid)).toThrow(BuilderAttributionError);
    }
  });

  it("rejects codes longer than one length byte", () => {
    expect(() => encodeBuilderSuffix(`bc_${"a".repeat(300)}`)).toThrow(/at most 255/);
  });

  it("rejects malformed proof payloads", () => {
    for (const invalid of ["", "0x", "abc", "0xzz"]) {
      expect(() => encodeBuilderProof(invalid, "bc_c4zqoeov")).toThrow(BuilderAttributionError);
    }
  });

  it("rejects suffixes without the marker or schema byte", () => {
    expect(() => decodeSuffix("00")).toThrow(/marker/);
    expect(() => decodeSuffix(`62635f63347a716f656f760b01${ERC8021_MARKER}`)).toThrow(/schema-0/);
  });
});
