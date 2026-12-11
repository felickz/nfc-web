import assert from "node:assert/strict";
import { test } from "node:test";
import { describeRecord, makeRecord } from "../docs/records.js";

const bytes = (text) => new DataView(new TextEncoder().encode(text).buffer);

test("creates an NDEF link and normalizes the URL", () => {
  assert.deepEqual(makeRecord("url", { value: " https://example.com " }), {
    recordType: "url",
    data: "https://example.com/",
  });
  assert.equal(makeRecord("url", { value: "http://example.org/path" }).data, "http://example.org/path");
});

test("rejects incomplete links, other schemes, and embedded credentials", () => {
  for (const value of ["example.com", "javascript:alert(1)", "https://user:pass@example.org/"]) {
    assert.throws(() => makeRecord("url", { value }), /http/i);
  }
});

test("preserves Unicode and whitespace in text and rejects blank input", () => {
  assert.deepEqual(makeRecord("text", { value: "  Héllo\n世界  " }, "en-GB"), {
    recordType: "text",
    data: "  Héllo\n世界  ",
    lang: "en-GB",
  });
  assert.throws(() => makeRecord("text", { value: " \n " }), /Enter text/);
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

test("writes phone numbers and SMS as URI records", () => {
  assert.deepEqual(makeRecord("phone", { phone: "+1 (202) 555-0142" }), {
    recordType: "url",
    data: "tel:+12025550142",
  });
  assert.deepEqual(makeRecord("sms", { phone: "+12025550142", body: "See you? & 世界" }), {
    recordType: "url",
    data: "sms:+12025550142?body=See%20you%3F%20%26%20%E4%B8%96%E7%95%8C",
  });
  assert.equal(makeRecord("sms", { phone: "23456" }).data, "sms:23456");
  assert.throws(() => makeRecord("phone", { phone: "+123?body=oops" }), /phone number/);
});

test("writes an email with optional subject and body without creating extra headers", () => {
  assert.equal(makeRecord("email", { email: "hello@example.org" }).data, "mailto:hello@example.org");
  assert.deepEqual(makeRecord("email", {
    email: "hello+tag@example.org", subject: "A & B", body: "One\nTwo",
  }), {
    recordType: "url",
    data: "mailto:hello%2Btag@example.org?subject=A%20%26%20B&body=One%0D%0ATwo",
  });
  assert.throws(() => makeRecord("email", { email: "hello@example.org?bcc=someone@example.org" }), /one email/);
});

test("writes geographic coordinates and checks both axes", () => {
  assert.deepEqual(makeRecord("location", { latitude: "+.5", longitude: "-77.0365" }), {
    recordType: "url",
    data: "geo:0.5,-77.0365",
  });
  assert.equal(makeRecord("location", { latitude: "-90", longitude: "180" }).data, "geo:-90,180");
  assert.throws(() => makeRecord("location", { latitude: "91", longitude: "0" }), /latitude/);
  assert.throws(() => makeRecord("location", { latitude: "0", longitude: "-181" }), /longitude/);
  assert.throws(() => makeRecord("location", { latitude: "0", longitude: "" }), /longitude/);
});

test("writes a UTF-8 vCard with structured and display names, and optional fields", () => {
  const record = makeRecord("contact", {
    firstName: "Zoë", lastName: "Park, Jr.; II", phone: "+1 202 555 0142", email: "zoe@example.org",
  });
  assert.equal(record.recordType, "mime");
  assert.equal(record.mediaType, "text/vcard");
  assert.equal(new TextDecoder().decode(record.data), [
    "BEGIN:VCARD", "VERSION:3.0", "N:Park\\, Jr.\\; II;Zoë;;;", "FN:Zoë Park\\, Jr.\\; II",
    "TEL:+12025550142", "EMAIL:zoe@example.org", "END:VCARD", "",
  ].join("\r\n"));

  const lastName = "世".repeat(40);
  const longCard = new TextDecoder().decode(makeRecord("contact", { lastName }).data);
  assert.ok(longCard.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(longCard.replaceAll("\r\n ", "").includes(`FN:${lastName}\r\n`));
  assert.throws(() => makeRecord("contact", { firstName: " " }), /first or last name/);
});

test("encodes WPA2 and open Wi-Fi credentials as big-endian WSC attributes", () => {
  const record = makeRecord("wifi", { ssid: "Café", security: "wpa2", password: "12345678" });
  assert.equal(record.recordType, "mime");
  assert.equal(record.mediaType, "application/vnd.wfa.wsc");
  assert.equal(Buffer.from(record.data).toString("hex"), [
    "100e0030", "1026000101", "10450005436166c3a9", "100300020020",
    "100f00020008", "102700083132333435363738", "10200006ffffffffffff",
  ].join(""));
  const open = makeRecord("wifi", { ssid: "Cafe", security: "open", password: "ignored-password" });
  assert.equal(Buffer.from(open.data).toString("hex"), [
    "100e0027", "1026000101", "1045000443616665", "100300020001",
    "100f00020001", "10270000", "10200006ffffffffffff",
  ].join(""));
});

test("validates Wi-Fi byte limits, authentication type, and WPA2 keys", () => {
  assert.throws(() => makeRecord("wifi", { ssid: "é".repeat(17), security: "open" }), /network name/);
  assert.throws(() => makeRecord("wifi", { ssid: "Cafe", security: "wpa3" }), /Open or WPA2/);
  for (const password of ["short", "é".repeat(16), "z".repeat(64)]) {
    assert.throws(() => makeRecord("wifi", { ssid: "Cafe", security: "wpa2", password }), /WPA2 password/);
  }
  assert.doesNotThrow(() => makeRecord("wifi", { ssid: "é".repeat(16), security: "wpa2", password: "f".repeat(64) }));
});

test("labels new record types on read without exposing the Wi-Fi password in the preview", () => {
  for (const [type, fields, label] of [
    ["phone", { phone: "12345" }, "Phone number"],
    ["email", { email: "a@example.org" }, "Email"],
    ["sms", { phone: "12345" }, "SMS message"],
    ["location", { latitude: "0", longitude: "0" }, "Location"],
  ]) {
    const record = makeRecord(type, fields);
    assert.deepEqual(describeRecord({ ...record, data: bytes(record.data) }), { label, value: record.data });
  }
  const contact = makeRecord("contact", { firstName: "Zoë" });
  assert.equal(describeRecord(contact).label, "Contact card");
  assert.match(describeRecord(contact).value, /FN:Zoë/);
  assert.deepEqual(
    describeRecord(makeRecord("wifi", { ssid: "Cafe", security: "wpa2", password: "abcdefgh" })),
    { label: "Wi-Fi network" },
  );
});
