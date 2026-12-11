import assert from "node:assert/strict";
import { test } from "node:test";
import { describeRecord, makeRecord } from "../docs/records.js";

const bytes = (text) => new DataView(new TextEncoder().encode(text).buffer);

test("creates an NDEF link and normalizes the URL", () => {
  assert.deepEqual(makeRecord("url", " https://example.com "), {
    recordType: "url",
    data: "https://example.com/",
  });
  assert.equal(makeRecord("url", "http://example.org/path").data, "http://example.org/path");
});

test("rejects incomplete links, other schemes, and embedded credentials", () => {
  for (const value of ["example.com", "javascript:alert(1)", "https://user:pass@example.org/"]) {
    assert.throws(() => makeRecord("url", value), /http/i);
  }
});

test("preserves Unicode and whitespace in text and rejects blank input", () => {
  assert.deepEqual(makeRecord("text", "  Héllo\n世界  ", "en-GB"), {
    recordType: "text",
    data: "  Héllo\n世界  ",
    lang: "en-GB",
  });
  assert.throws(() => makeRecord("text", " \n "), /Enter a value/);
});

test("reads UTF-8 and UTF-16 NDEF text records", () => {
  assert.deepEqual(describeRecord({ recordType: "text", data: bytes("世界") }), {
    label: "Text",
    value: "世界",
  });
  assert.deepEqual(
    describeRecord({
      recordType: "text",
      encoding: "utf-16",
      data: new DataView(Uint8Array.of(0xfe, 0xff, 0x4e, 0x16).buffer),
    }),
    { label: "Text", value: "世" },
  );
});

test("shows unrecognized text encodings without failing the scan", () => {
  assert.deepEqual(
    describeRecord({ recordType: "text", encoding: "unknown", data: bytes("hello") }),
    { label: "Text", value: "This text encoding could not be read." },
  );
});

test("reads both NDEF URL record types", () => {
  for (const recordType of ["url", "absolute-url"]) {
    assert.deepEqual(describeRecord({ recordType, data: bytes("https://example.com/") }), {
      label: "Link",
      value: "https://example.com/",
    });
  }
});

test("reports empty and other NDEF record types", () => {
  assert.deepEqual(describeRecord({ recordType: "empty" }), { label: "Empty record" });
  assert.deepEqual(describeRecord({ recordType: "mime", mediaType: "image/png" }), {
    label: "image/png",
    value: "Preview unavailable for this record type.",
  });
});
