// Run with: node --test scripts/test-report-exports.cjs
// Compile the real TS services in Node; only Vite's environment and browser I/O are replaced.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const ExcelJS = require("exceljs");
require.extensions[".ts"] = (module, filename) => {
  const source = fs
    .readFileSync(filename, "utf8")
    .replace(/import\.meta\.env/g, "({})");
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  module._compile(result.outputText, filename);
};
require.extensions[".tsx"] = require.extensions[".ts"];
require.extensions[".css"] = () => {};
global.window = { location: { origin: "https://example.test" } };
let token = "sample-account";
global.localStorage = { getItem: () => token };
let blobs = [];
URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return "blob:sample-export";
};
URL.revokeObjectURL = () => {};
global.document = { createElement: () => ({ click() {} }) };
const nativeTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...args) =>
  nativeTimeout(fn, ms === 30_000 ? 1 : ms, ...args);

const services = path.join(
  __dirname,
  "../src/pages/Reports/dashboard/services",
);
const data = require(path.join(services, "reportData.ts"));
const exportsApi = require(path.join(services, "reportExport.ts"));
const { normalizeStudentReport, normalizeStudentSummary } = require(
  path.join(services, "studentApi.ts"),
);
const student = (id) => ({
  id: `student-${id}`,
  firstName: "תלמיד",
  lastName: String(id),
  taz: "012345678",
  email: `student${id}@example.com`,
  class: "מחזור א",
  status: "active",
  clientHours: id,
  signatureSubmitted: id % 2 === 0,
});
const rawReport = (s, clients = []) => ({
  student: s,
  contacts: {
    clients,
    mentors: [
      {
        id: "mentor-contact",
        name: "מדריכה שהוזנה",
        phone: "0501234567",
        email: "contact@example.com",
        approvedHours: 3,
        pendingHours: 2,
      },
    ],
    therapists: [
      { id: "therapist", name: "מטפל אישי", phone: "0502222222", hours: 4 },
    ],
  },
});
const centerClient = {
  id: "center-client",
  name: "=1+1",
  clientInstitution: "trainingCenter",
  trainingCenter: {
    name: "אנוש",
    city: "אשדוד",
    contactPerson: "נועה",
    contactPhone: "0500000000",
  },
  hours: 7,
};
const filters = {
  options: {
    query: "sample",
    className: "מחזור א",
    status: "all",
    sortBy: "name",
    sortDirection: "asc",
  },
  signatureMissingOnly: false,
  center: "",
};
function mockFetch(students, reportFor = (s) => rawReport(s), mentors = []) {
  const calls = [];
  global.fetch = async (input) => {
    const url = new URL(String(input), window.location.origin);
    calls.push(url);
    const page = Number(url.searchParams.get("page") || 1),
      limit = Number(url.searchParams.get("limit") || 50);
    let body;
    if (url.pathname.endsWith("/reports/students"))
      body = {
        students: students.slice((page - 1) * limit, page * limit),
        total: students.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(students.length / limit)),
      };
    else if (url.pathname.includes("/reports/students/")) {
      const s = students.find((s) => s.id === url.pathname.split("/").at(-1));
      body = await reportFor(s);
      if (body === "error") return new Response("{}", { status: 500 });
    } else if (url.pathname.endsWith("/reports/mentors"))
      body = {
        mentors: mentors.slice((page - 1) * limit, page * limit),
        total: mentors.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(mentors.length / limit)),
      };
    else throw Error(`Unexpected URL: ${url}`);
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return calls;
}
async function readDownload() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await blobs.at(-1).arrayBuffer()));
  return workbook;
}

test("student exports include every page and preserve API filters", async () => {
  blobs = [];
  const students = Array.from({ length: 101 }, (_, i) => student(i + 1));
  const calls = mockFetch(students);
  const count = await exportsApi.exportDashboard({
    kind: "students",
    scope: "all",
    students: {
      filters,
      visible: [normalizeStudentSummary(students[0])],
      page: 1,
      total: 101,
    },
  });
  assert.equal(count, 101);
  assert.equal(calls.length, 2);
  assert.deepEqual(
    calls.map((url) => url.searchParams.get("page")),
    ["1", "2"],
  );
  assert.ok(
    calls.every(
      (url) =>
        url.searchParams.get("status") === "all" &&
        url.searchParams.get("class") === "מחזור א" &&
        url.searchParams.get("query") === "sample",
    ),
  );
  const book = await readDownload();
  assert.equal(book.worksheets[0].rowCount, 102);
  assert.equal(book.worksheets[0].getRow(2).getCell(2).value, "012345678");
});
test("displayed-page export uses exactly the displayed students without requerying", async () => {
  blobs = [];
  const calls = mockFetch([]);
  const visible = [normalizeStudentSummary(student(101))];
  assert.equal(
    await exportsApi.exportDashboard({
      kind: "students",
      scope: "page",
      students: { filters, visible, page: 3, total: 101 },
    }),
    1,
  );
  assert.equal(calls.length, 0);
  assert.equal((await readDownload()).worksheets[0].rowCount, 2);
});
test("contact workbook separates four types, preserves student association and structured center details", async () => {
  const first = normalizeStudentReport(
    rawReport(student(1), [
      centerClient,
      {
        id: "clinic",
        name: "א.ב",
        clientInstitution: "privateClinic",
        hours: 2,
      },
    ]),
  );
  const second = normalizeStudentReport(
    rawReport(student(2), [{ ...centerClient, id: "other-center-contact" }]),
  );
  const book = await exportsApi.createContactsWorkbook([first, second]);
  const roundTrip = new ExcelJS.Workbook();
  await roundTrip.xlsx.load(await book.xlsx.writeBuffer());
  assert.deepEqual(
    roundTrip.worksheets.map((sheet) => sheet.name),
    [
      "מטופלים - מרכזי הכשרה",
      "מטופלים - קליניקה פרטית",
      "מדריכים",
      "מטפלים אישיים",
    ],
  );
  const centers = roundTrip.worksheets[0];
  assert.equal(centers.rowCount, 3);
  assert.equal(centers.getRow(2).getCell(1).value, "תלמיד 1");
  assert.equal(centers.getRow(3).getCell(1).value, "תלמיד 2");
  assert.equal(centers.getRow(2).getCell(6).value, "=1+1"); // literal text, never a formula
  assert.equal(centers.getRow(2).getCell(8).value, "אנוש");
  assert.equal(centers.getRow(2).getCell(9).value, "אשדוד");
  assert.equal(centers.getRow(2).getCell(11).value, "0500000000");
  assert.ok(centers.views[0].rightToLeft);
  assert.equal(centers.views[0].ySplit, 1);
  assert.ok(centers.autoFilter);
  assert.equal(roundTrip.worksheets[1].rowCount, 2);
});
test("unknown client institution is retained rather than silently omitted", async () => {
  const book = await exportsApi.createContactsWorkbook([
    normalizeStudentReport(
      rawReport(student(1), [{ id: "old", name: "ישן", hours: 1 }]),
    ),
  ]);
  assert.equal(book.worksheets.length, 5);
  assert.equal(book.worksheets[4].rowCount, 2);
});
test("legacy center names survive partially filled structured details", () => {
  const report = normalizeStudentReport(
    rawReport(student(1), [
      {
        id: "legacy",
        clientInstitution: "trainingCenter",
        name: "א.ב",
        clientTrainingCenterInfo: "אנוש",
        trainingCenter: { name: "", city: "אשדוד", contactPerson: "" },
      },
    ]),
  );
  const contact = report.contacts.clients[0];
  assert.equal(data.trainingCenterName(contact), "אנוש");
  assert.equal(data.matchesCenter(contact, "אנוש"), true);
});
test("center and signature filters inspect all pages and distinguish private clinics", async () => {
  token = "center-test";
  const students = Array.from({ length: 101 }, (_, i) => student(i + 1));
  const calls = mockFetch(students, (s) =>
    rawReport(s, [
      s.id === "student-101"
        ? centerClient
        : { id: "private", name: "אנוש", clientInstitution: "privateClinic" },
    ]),
  );
  const matches = await data.matchingStudents({
    ...filters,
    center: " אנוש ",
    signatureMissingOnly: true,
  });
  assert.deepEqual(
    matches.map((s) => s.id),
    ["student-101"],
  );
  assert.equal(
    calls.filter((url) => url.pathname.endsWith("/reports/students")).length,
    2,
  );
  assert.ok(
    data.matchesCenter(
      { institution: "trainingCenter", trainingCenterInfo: "אנוש, אשדוד" },
      "אנוש",
    ),
  );
  assert.equal(
    data.matchesCenter(
      { institution: "privateClinic", trainingCenterInfo: "אנוש" },
      "אנוש",
    ),
    false,
  );
});
test("report lookup is bounded, reused within an account, and cleared on account change", async () => {
  token = "cache-first";
  const students = Array.from({ length: 8 }, (_, i) => student(i + 1));
  let active = 0,
    peak = 0;
  const calls = mockFetch(students, async (s) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => nativeTimeout(resolve, 2));
    active--;
    return rawReport(s, [centerClient]);
  });
  await data.loadContactReports(students.map(normalizeStudentSummary));
  assert.ok(peak > 1 && peak <= 4);
  assert.equal(calls.length, 8);
  await data.loadContactReports(students.map(normalizeStudentSummary));
  assert.equal(calls.length, 8);
  token = "cache-second";
  await data.loadContactReports(students.map(normalizeStudentSummary));
  assert.equal(calls.length, 16);
});
test("a failed report prevents any partial download, and cancelled exports do not download", async () => {
  token = "failure";
  blobs = [];
  const students = [student(1)];
  mockFetch(students, () => "error");
  const context = {
    filters,
    visible: students.map(normalizeStudentSummary),
    page: 1,
    total: 1,
  };
  await assert.rejects(
    exportsApi.exportDashboard({
      kind: "contacts",
      scope: "all",
      students: context,
    }),
  );
  assert.equal(blobs.length, 0);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    exportsApi.exportDashboard({
      kind: "students",
      scope: "all",
      students: context,
      signal: controller.signal,
    }),
  );
  assert.equal(blobs.length, 0);
});
test("registered mentor export paginates mentor accounts, separately from student mentor contacts", async () => {
  blobs = [];
  const mentors = Array.from({ length: 101 }, (_, i) => ({
    id: `mentor-${i}`,
    firstName: "מדריך רשום",
    lastName: String(i),
    email: `mentor${i}@example.com`,
    studentCount: 0,
    submittedHours: { mentorApproved: 3, mentorPending: 1 },
  }));
  const calls = mockFetch([], undefined, mentors);
  assert.equal(
    await exportsApi.exportDashboard({
      kind: "mentors",
      scope: "all",
      mentors: {
        options: { query: "registered" },
        visible: [],
        total: 101,
        page: 1,
      },
    }),
    101,
  );
  assert.equal(calls.length, 2);
  assert.ok(
    calls.every(
      (url) =>
        url.pathname.endsWith("/reports/mentors") &&
        url.searchParams.get("query") === "registered",
    ),
  );
  assert.equal((await readDownload()).worksheets[0].rowCount, 102);
  await assert.rejects(
    exportsApi.exportDashboard({ kind: "mentors", scope: "page" }),
  );
});
test('export menu offers all three types and defaults to all pages', () => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { DashboardExport } = require(path.join(__dirname, '../src/pages/Reports/dashboard/components/DashboardExport.tsx'));
  const html = renderToStaticMarkup(React.createElement(DashboardExport, { students: { filters, visible: [], total: 105, page: 1 } }));
  for (const text of ['תלמידים', 'אנשי קשר של התלמידים', 'מדריכים רשומים', 'כל התוצאות בכל העמודים', 'העמוד המוצג בלבד']) assert.ok(html.includes(text));
  assert.match(html, /name="export-scope"[^>]*checked=""[^>]*value="all"|name="export-scope"[^>]*value="all"[^>]*checked=""/);
});
