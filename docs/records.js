const utf8 = new TextEncoder();
const decoder = new TextDecoder();
const vcardType = "text/vcard";
const wifiType = "application/vnd.wfa.wsc";
const uriLabels = new Map([
  ["tel", "Phone number"],
  ["mailto", "Email"],
  ["sms", "SMS message"],
  ["geo", "Location"],
]);

function linkUrl(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Enter a complete link starting with http:// or https://.");
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Enter an HTTP or HTTPS link without a username or password.");
  }
  return url.href;
}

function phoneNumber(value) {
  const phone = value.trim().replace(/[ ().-]/g, "");
  if (!/^\+?[0-9]{1,15}$/.test(phone)) {
    throw new Error("Enter a phone number with up to 15 digits, including the country code if needed.");
  }
  return phone;
}

function emailAddress(value) {
  const email = value.trim();
  if (!/^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*$/i.test(email)) {
    throw new Error("Enter one email address.");
  }
  return email;
}

function emailUrl({ email, subject = "", body = "" }) {
  const [local, domain] = emailAddress(email).split("@");
  const headers = [];
  if (subject) headers.push(`subject=${encodeURIComponent(subject.replace(/[\r\n]+/g, " "))}`);
  if (body) headers.push(`body=${encodeURIComponent(body.replace(/\r\n|\r|\n/g, "\r\n"))}`);
  return `mailto:${encodeURIComponent(local)}@${domain}${headers.length ? `?${headers.join("&")}` : ""}`;
}

function coordinate(value, limit, label) {
  const degrees = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(degrees) ||
      Math.abs(Number(degrees)) > limit) {
    throw new Error(`Enter a ${label} from -${limit} to ${limit} in decimal degrees.`);
  }
  return degrees.replace(/^\+/, "").replace(/^(-?)\./, (_, sign) => `${sign}0.`);
}

function escapeVcard(value) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
}

function foldVcardLine(line) {
  if (utf8.encode(line).length <= 75) return line;
  let result = "";
  let length = 0;
  for (const character of line) {
    const bytes = utf8.encode(character).length;
    if (length + bytes > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += character;
    length += bytes;
  }
  return result;
}

function contactCard({ firstName = "", lastName = "", phone = "", email = "" }) {
  const first = escapeVcard(firstName.trim());
  const last = escapeVcard(lastName.trim());
  const fullName = [first, last].filter(Boolean).join(" ");
  if (!fullName) throw new Error("Enter a first or last name.");

  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${last};${first};;;`, `FN:${fullName}`];
  if (phone.trim()) lines.push(`TEL:${phoneNumber(phone)}`);
  if (email.trim()) lines.push(`EMAIL:${escapeVcard(emailAddress(email))}`);
  lines.push("END:VCARD", "");
  return utf8.encode(lines.map(foldVcardLine).join("\r\n"));
}

function wifiConfig({ ssid, security, password = "" }) {
  const name = utf8.encode(ssid);
  if (!name.length || name.length > 32) {
    throw new Error("Enter a network name of 1–32 UTF-8 bytes.");
  }
  if (security !== "open" && security !== "wpa2") {
    throw new Error("Choose Open or WPA2 Personal.");
  }
  const open = security === "open";
  if (!open && !/^(?:[ -~]{8,63}|[\da-f]{64})$/i.test(password)) {
    throw new Error("Enter a WPA2 password with 8–63 printable ASCII characters or a 64-digit hexadecimal key.");
  }

  // Wi-Fi Simple Configuration Credential attributes are big-endian TLVs.
  const attributes = [
    [0x1026, Uint8Array.of(1)],                        // Network index
    [0x1045, name],                                    // SSID
    [0x1003, Uint8Array.of(0, open ? 0x01 : 0x20)],     // Open or WPA2-PSK
    [0x100f, Uint8Array.of(0, open ? 0x01 : 0x08)],     // None or AES
    [0x1027, utf8.encode(open ? "" : password)],       // Network key
    [0x1020, new Uint8Array(6).fill(0xff)],             // Wildcard MAC address
  ];
  const length = attributes.reduce((total, [, data]) => total + 4 + data.length, 0);
  const payload = new Uint8Array(4 + length);
  const view = new DataView(payload.buffer);
  view.setUint16(0, 0x100e); // Credential
  view.setUint16(2, length);
  let offset = 4;
  for (const [type, data] of attributes) {
    view.setUint16(offset, type);
    view.setUint16(offset + 2, data.length);
    payload.set(data, offset + 4);
    offset += data.length + 4;
  }
  return payload;
}

export function makeRecord(type, fields, language = "en") {
  switch (type) {
    case "text":
      if (!fields.value.trim()) throw new Error("Enter text to write.");
      return { recordType: "text", data: fields.value, lang: language };
    case "url":
      return { recordType: "url", data: linkUrl(fields.value) };
    case "phone":
      return { recordType: "url", data: `tel:${phoneNumber(fields.phone)}` };
    case "email":
      return { recordType: "url", data: emailUrl(fields) };
    case "sms": {
      const number = phoneNumber(fields.phone);
      const body = fields.body ? `?body=${encodeURIComponent(fields.body)}` : "";
      return { recordType: "url", data: `sms:${number}${body}` };
    }
    case "contact":
      return { recordType: "mime", mediaType: vcardType, data: contactCard(fields) };
    case "wifi":
      return { recordType: "mime", mediaType: wifiType, data: wifiConfig(fields) };
    case "location": {
      const latitude = coordinate(fields.latitude, 90, "latitude");
      const longitude = coordinate(fields.longitude, 180, "longitude");
      return { recordType: "url", data: `geo:${latitude},${longitude}` };
    }
    default:
      throw new Error("Choose a record type.");
  }
}

export function describeRecord({ recordType, mediaType, encoding, data }) {
  switch (recordType) {
    case "text": {
      try {
        let decoderEncoding = encoding || "utf-8";
        if (decoderEncoding === "utf-16") {
          // NDEF UTF-16 defaults to big-endian when there is no byte order mark.
          const littleEndian = data?.byteLength >= 2 && data.getUint16(0) === 0xfffe;
          decoderEncoding = littleEndian ? "utf-16le" : "utf-16be";
        }
        return { label: "Text", value: new TextDecoder(decoderEncoding).decode(data) };
      } catch {
        return { label: "Text", value: "This text encoding could not be read." };
      }
    }
    case "url":
    case "absolute-url": {
      const value = decoder.decode(data);
      const scheme = value.split(":", 1)[0].toLowerCase();
      return { label: uriLabels.get(scheme) || "Link", value };
    }
    case "mime":
      if (mediaType === wifiType) return { label: "Wi-Fi network" };
      if (mediaType === vcardType || mediaType === "text/x-vcard") {
        return { label: "Contact card", value: decoder.decode(data) };
      }
      break;
    case "empty":
      return { label: "Empty record" };
  }
  return { label: mediaType || recordType, value: "Preview unavailable for this record type." };
}
