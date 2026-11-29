/**
 * ERC-8021 builder-code attribution encoder.
 *
 * The byte layout below is the schema-0 suffix described in the Base migration
 * handoff:
 *
 *   APP_PAYLOAD_HEX || BUILDER_CODE_ASCII_HEX
 *     || CODE_BYTE_LENGTH_1B || 00
 *     || 80218021802180218021802180218021
 *
 * Encoding is not verification. A transaction carrying this suffix is not a
 * verified Builder Circle submission until the current official tooling has
 * confirmed it. The web application never appends this suffix to a mainnet
 * transaction in this release.
 */

export const ERC8021_MARKER = "80218021802180218021802180218021";

/** Schema-0 suffix terminator bytes: code length, then a zero metadata byte. */
export const ERC8021_SCHEMA_0 = "00";

export const BUILDER_CODE_PATTERN = /^bc_[A-Za-z0-9_]+$/;
export const MAX_BUILDER_CODE_BYTES = 255;

export class BuilderAttributionError extends Error {
  override readonly name = "BuilderAttributionError";

  constructor(
    readonly code: "INVALID_BUILDER_CODE" | "CODE_TOO_LONG" | "INVALID_PROOF" | "INVALID_SUFFIX",
    message: string,
  ) {
    super(message);
  }
}

export function toHex(bytes: Uint8Array): string {
  let encoded = "";
  for (const byte of bytes) encoded += byte.toString(16).padStart(2, "0");
  return encoded;
}

function utf8BuilderCode(builderCode: string): Uint8Array {
  const code = builderCode.trim();
  if (!BUILDER_CODE_PATTERN.test(code)) {
    throw new BuilderAttributionError(
      "INVALID_BUILDER_CODE",
      "Builder code must start with bc_ and contain only letters, digits or underscores.",
    );
  }
  const bytes = new TextEncoder().encode(code);
  if (bytes.length > MAX_BUILDER_CODE_BYTES) {
    throw new BuilderAttributionError(
      "CODE_TOO_LONG",
      `Builder code must be at most ${MAX_BUILDER_CODE_BYTES} UTF-8 bytes.`,
    );
  }
  return bytes;
}

/**
 * Encode the builder-code suffix (without an application payload).
 *
 * Reference vector from the handoff:
 * `encodeSuffix("bc_c4zqoeov")` must equal
 * `62635f63347a716f656f760b0080218021802180218021802180218021`.
 */
export function encodeSuffix(builderCode: string): string {
  const bytes = utf8BuilderCode(builderCode);
  return (
    toHex(bytes) + bytes.length.toString(16).padStart(2, "0") + ERC8021_SCHEMA_0 + ERC8021_MARKER
  );
}

/**
 * Encode an application proof payload followed by the builder suffix.
 *
 * `proof` may be supplied with or without a `0x` prefix. The returned value
 * includes `0x` because it is intended for transaction calldata.
 */
export function encodeProof(proof: string, builderCode: string): `0x${string}` {
  const trimmed = proof.trim();
  const payload = trimmed.startsWith("0x") || trimmed.startsWith("0X") ? trimmed.slice(2) : trimmed;
  if (payload.length === 0 || payload.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(payload)) {
    throw new BuilderAttributionError(
      "INVALID_PROOF",
      "Proof payload must be a non-empty, even-length hexadecimal string.",
    );
  }
  return `0x${payload.toLowerCase()}${encodeSuffix(builderCode)}`;
}

export interface DecodedBuilderSuffix {
  readonly builderCode: string;
  readonly codeBytes: number;
  readonly suffixHex: string;
}

/**
 * Decode a schema-0 builder suffix. This is a local consistency check only; it
 * does not prove that Base tooling recognised the attribution.
 */
export function decodeSuffix(suffixHex: string): DecodedBuilderSuffix {
  const hex = suffixHex.trim().replace(/^0x/i, "").toLowerCase();
  const markerIndex = hex.lastIndexOf(ERC8021_MARKER);
  if (markerIndex < 0) {
    throw new BuilderAttributionError("INVALID_SUFFIX", "ERC-8021 marker is missing.");
  }
  const beforeMarker = hex.slice(0, markerIndex);
  if (beforeMarker.length < 4) {
    throw new BuilderAttributionError("INVALID_SUFFIX", "Suffix is too short to contain a code.");
  }
  const schema = beforeMarker.slice(-2);
  if (schema !== ERC8021_SCHEMA_0) {
    throw new BuilderAttributionError("INVALID_SUFFIX", "Only schema-0 suffixes are supported.");
  }
  const lengthHex = beforeMarker.slice(-4, -2);
  const codeBytes = Number.parseInt(lengthHex, 16);
  if (!Number.isInteger(codeBytes) || codeBytes <= 0) {
    throw new BuilderAttributionError("INVALID_SUFFIX", "Suffix has an invalid code length.");
  }
  const codeHexLength = codeBytes * 2;
  const start = beforeMarker.length - 4 - codeHexLength;
  if (start < 0) {
    throw new BuilderAttributionError("INVALID_SUFFIX", "Suffix code length exceeds the payload.");
  }
  const codeHex = beforeMarker.slice(start, beforeMarker.length - 4);
  let builderCode: string;
  try {
    builderCode = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(codeHex.match(/.{2}/g) ?? [], (pair) => Number.parseInt(pair, 16)),
    );
  } catch {
    throw new BuilderAttributionError("INVALID_SUFFIX", "Suffix code is not valid UTF-8.");
  }
  if (!BUILDER_CODE_PATTERN.test(builderCode)) {
    throw new BuilderAttributionError(
      "INVALID_SUFFIX",
      "Suffix does not contain a valid builder code.",
    );
  }
  return { builderCode, codeBytes, suffixHex: hex };
}

/** True when the suffix contains a structurally valid schema-0 builder code. */
export function isEncodedBuilderSuffix(value: string): boolean {
  try {
    decodeSuffix(value);
    return true;
  } catch {
    return false;
  }
}
