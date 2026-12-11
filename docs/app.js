import { describeRecord, makeRecord } from "./records.js";

const byId = (id) => document.getElementById(id);
const readMode = byId("read-mode");
const writeMode = byId("write-mode");
const scan = byId("scan");
const write = byId("write");
const cancel = byId("cancel");
const status = byId("status");
const writeForm = byId("write-form");
const recordType = byId("record-type");
const recordFields = writeForm.querySelectorAll("[data-record]");
const wifiSecurity = byId("wifi-security");
const supported = window.isSecureContext && typeof window.NDEFReader === "function";

let active;

function updateStatus(text, error = false) {
  status.dataset.error = String(error);
  status.textContent = text;
}

function updateControls() {
  scan.disabled = write.disabled = !supported || Boolean(active);
  cancel.hidden = !active;
  recordType.disabled = Boolean(active);
  updateFields();
}

function endOperation() {
  const controller = active;
  active = undefined;
  controller?.abort();
  updateControls();
}

function switchMode(mode) {
  const reading = mode === "read";
  if (readMode.getAttribute("aria-pressed") === String(reading)) return;
  endOperation();
  readMode.setAttribute("aria-pressed", String(reading));
  writeMode.setAttribute("aria-pressed", String(!reading));
  byId("read-panel").hidden = !reading;
  byId("write-panel").hidden = reading;
  if (supported) updateStatus("");
}

function updateFields() {
  for (const fields of recordFields) {
    fields.hidden = fields.dataset.record !== recordType.value;
    fields.disabled = fields.hidden || Boolean(active);
  }
  const open = wifiSecurity.value === "open";
  byId("wifi-password-field").hidden = byId("wifi-password").disabled = open;
}

function showTag({ serialNumber, message: tag }) {
  const serial = byId("serial");
  serial.textContent = serialNumber ? `Serial number: ${serialNumber}` : "";
  serial.hidden = !serialNumber;
  byId("empty").hidden = tag.records.length > 0;
  const items = Array.from(tag.records, (record) => {
    const { label, value } = describeRecord(record);
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = label;
    item.append(title);
    if (value !== undefined) {
      const text = document.createElement("p");
      text.textContent = value;
      item.append(text);
    }
    return item;
  });
  byId("records").replaceChildren(...items);
  byId("result").hidden = false;
}

function nfcError(error, action) {
  switch (error.name) {
    case "NotAllowedError":
      return "Allow NFC access in Chrome and try again.";
    case "NotSupportedError":
    case "NotReadableError":
      return "NFC is unavailable. Check that it is enabled in Android settings.";
    default:
      return action === "write"
        ? "Could not write to the tag. Check that it is writable and has enough space."
        : "Could not start scanning. Check that NFC is enabled and try again.";
  }
}

async function runNfc(action, record) {
  if (!supported || active) return;
  const controller = new AbortController();
  const { signal } = controller;
  active = controller;
  updateControls();
  updateStatus(action === "read"
    ? "Hold a tag against the back of your phone to read it."
    : "Hold a writable tag against the back of your phone until writing finishes.");

  try {
    const reader = new NDEFReader();
    if (action === "read") {
      reader.addEventListener("readingerror", () => {
        updateStatus("Could not read this tag. Try moving it closer or use another NDEF tag.", true);
      }, { signal });
      reader.addEventListener("reading", (event) => {
        showTag(event);
        endOperation();
        updateStatus("Tag read.");
      }, { signal });
      await reader.scan({ signal });
    } else {
      await reader.write({ records: [record] }, { signal });
      if (active !== controller) return;
      endOperation();
      updateStatus("Tag written.");
    }
  } catch (error) {
    if (active !== controller) return;
    endOperation();
    updateStatus(nfcError(error, action), true);
  }
}

readMode.addEventListener("click", () => switchMode("read"));
writeMode.addEventListener("click", () => switchMode("write"));
writeForm.addEventListener("change", (event) => {
  if (event.target === recordType || event.target === wifiSecurity) {
    updateFields();
    if (supported) updateStatus("");
  }
});
scan.addEventListener("click", () => {
  byId("result").hidden = true;
  void runNfc("read");
});
cancel.addEventListener("click", () => {
  const trigger = byId("read-panel").hidden ? write : scan;
  endOperation();
  trigger.focus();
  updateStatus("NFC operation canceled.");
});
writeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!supported || active) return;

  const fields = Object.fromEntries(new FormData(writeForm));
  let record;
  try {
    record = makeRecord(recordType.value, fields, document.documentElement.lang);
  } catch (error) {
    updateStatus(error.message, true);
    return;
  }
  void runNfc("write", record);
});

updateControls();
if (!supported) {
  updateStatus("Web NFC is unavailable here. Open this HTTPS page in Chrome on an NFC-enabled Android phone.");
}
