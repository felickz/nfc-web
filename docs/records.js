export function makeRecord(type, value, language = "en") {
  if (!value.trim()) {
    throw new Error("Enter a value to write.");
  }

  if (type === "text") {
    return { recordType: "text", data: value, lang: language };
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Enter a complete link starting with http:// or https://.");
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Enter an HTTP or HTTPS link without a username or password.");
  }
  return { recordType: "url", data: url.href };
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
    case "absolute-url":
      return { label: "Link", value: new TextDecoder().decode(data) };
    case "empty":
      return { label: "Empty record" };
    default:
      return { label: mediaType || recordType, value: "Preview unavailable for this record type." };
  }
}
