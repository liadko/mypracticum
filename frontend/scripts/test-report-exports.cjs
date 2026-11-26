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
function mockFetch(students, contacts = [], mentors = []) {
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
    else if (url.pathname.endsWith("/reports/contacts")) {
      if (contacts === "error") return new Response("{}", { status: 500 });
      body = {
        contacts: contacts.slice((page - 1) * limit, page * limit),
        total: contacts.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(contacts.length / limit)),
      };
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
});
test("center and signature search is filtered by the backend without student report requests", async () => {
  const calls = mockFetch([student(101)]);
  const matches = await data.matchingStudents({
    ...filters,
    center: " אנוש ",
    signatureMissingOnly: true,
  });
  assert.equal(matches.length, 1);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].pathname.endsWith("/reports/students"));
  assert.equal(calls[0].searchParams.get("center"), "אנוש");
  assert.equal(calls[0].searchParams.get("signatureMissingOnly"), "true");
});
const contactRow = (i, type = "client") => ({
  student: student(Math.floor(i / 4) + 1),
  contact: {
    ...centerClient,
    id: `contact-${i}`,
    type,
    hours: 7,
    approvedHours: 3,
    pendingHours: 4,
  },
});
test("1040 contacts across 260 students export with two bulk requests and no per-student lookups", async () => {
  blobs = [];
  const rows = Array.from({ length: 1040 }, (_, i) => contactRow(i));
  const calls = mockFetch([], rows);
  const count = await exportsApi.exportDashboard({
    kind: "contacts",
    scope: "all",
    contacts: {
      options: {
        type: "client",
        center: "אנוש",
        className: "מחזור א",
        status: "all",
        sortBy: "hours",
        sortDirection: "desc",
        query: "א.ב",
        institution: "trainingCenter",
      },
      visible: [],
      total: 1040,
      page: 1,
    },
  });
  assert.equal(count, 1040);
  assert.equal(calls.length, 2);
  for (const url of calls) {
    assert.ok(url.pathname.endsWith("/reports/contacts"));
    for (const [key, value] of Object.entries({
      type: "client",
      center: "אנוש",
      class: "מחזור א",
      status: "all",
      sortBy: "hours",
      sortDirection: "desc",
      query: "א.ב",
      institution: "trainingCenter",
      limit: "1000",
    }))
      assert.equal(url.searchParams.get(key), value);
  }
  const book = await readDownload();
  assert.equal(book.worksheets[0].rowCount, 1041);
  assert.equal(book.worksheets[0].getRow(2).getCell(8).value, "אנוש");
});
test("current contacts page exports exactly the displayed rows without fetching", async () => {
  blobs = [];
  const calls = mockFetch([]);
  const row = {
    ...contactRow(1),
    student: normalizeStudentSummary(student(1)),
  };
  assert.equal(
    await exportsApi.exportDashboard({
      kind: "contacts",
      scope: "page",
      contacts: {
        options: { type: "client" },
        visible: [row],
        total: 1040,
        page: 2,
      },
    }),
    1,
  );
  assert.equal(calls.length, 0);
  assert.equal((await readDownload()).worksheets[0].rowCount, 2);
});
test("contacts exported from the student page use owner filters and selected student IDs in one request", async () => {
  const calls = mockFetch([], [contactRow(1)]);
  const context = {
    filters: { ...filters, center: "אנוש", signatureMissingOnly: true },
    visible: [normalizeStudentSummary(student(1))],
    page: 1,
    total: 260,
  };
  await exportsApi.exportDashboard({
    kind: "contacts",
    scope: "page",
    students: context,
  });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].pathname.endsWith("/reports/contacts"));
  assert.equal(calls[0].searchParams.get("studentIds"), "student-1");
  assert.equal(calls[0].searchParams.get("studentCenter"), "אנוש");
  assert.equal(calls[0].searchParams.get("studentQuery"), "sample");
  assert.equal(calls[0].searchParams.get("signatureMissingOnly"), "true");
  await assert.rejects(
    exportsApi.exportDashboard({
      kind: "contacts",
      scope: "page",
      students: { ...context, visible: [] },
    }),
  );
  assert.equal(calls.length, 1);
});
test("a failed report prevents any partial download, and cancelled exports do not download", async () => {
  token = "failure";
  blobs = [];
  const students = [student(1)];
  mockFetch(students, "error");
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
  const calls = mockFetch([], [], mentors);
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
test("export menu offers all three types and defaults to all pages", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { DashboardExport } = require(
    path.join(
      __dirname,
      "../src/pages/Reports/dashboard/components/DashboardExport.tsx",
    ),
  );
  const html = renderToStaticMarkup(
    React.createElement(DashboardExport, {
      students: { filters, visible: [], total: 105, page: 1 },
    }),
  );
  for (const text of [
    "תלמידים",
    "אנשי קשר של התלמידים",
    "מדריכים רשומים",
    "כל התוצאות בכל העמודים",
    "העמוד המוצג בלבד",
  ])
    assert.ok(html.includes(text));
  assert.match(
    html,
    /name="export-scope"[^>]*checked=""[^>]*value="all"|name="export-scope"[^>]*value="all"[^>]*checked=""/,
  );
});

test("contact view export menu preserves contact scope and defaults to all pages", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { DashboardExport } = require(
    path.join(
      __dirname,
      "../src/pages/Reports/dashboard/components/DashboardExport.tsx",
    ),
  );
  const html = renderToStaticMarkup(
    React.createElement(DashboardExport, {
      contacts: {
        options: { type: "client", center: "אנוש" },
        visible: [],
        total: 260,
        page: 1,
      },
    }),
  );
  assert.match(
    html,
    /name="export-kind"[^>]*checked=""[^>]*value="contacts"|name="export-kind"[^>]*value="contacts"[^>]*checked=""/,
  );
  assert.ok(html.includes("260 אנשי קשר תואמים"));
  assert.ok(!html.includes('value="students"'));
  assert.ok(html.includes('value="all"'));
});

test("bulk contact API preserves the linked mentor account ID", async () => {
  const row = {
    ...contactRow(1, "mentor"),
    mentorUserId: "registered-mentor-id",
  };
  const calls = mockFetch([], [row]);
  const { searchContacts } = require(path.join(services, "contactApi.ts"));
  const result = await searchContacts({ type: "mentor" });
  assert.equal(result.contacts[0].mentorUserId, "registered-mentor-id");
  assert.equal(calls.length, 1);
});
test("mentor page link targets the registered account and leaves modified clicks to the browser", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { MentorPageLink } = require(
    path.join(
      __dirname,
      "../src/pages/Reports/dashboard/components/MentorPageLink.tsx",
    ),
  );
  let selected,
    stopped = 0,
    prevented = 0;
  const props = {
    mentorUserId: "registered-mentor-id",
    onSelectMentor: (id) => (selected = id),
  };
  const link = MentorPageLink(props);
  assert.equal(
    link.props.href,
    "/reports?tab=mentors&mentorId=registered-mentor-id",
  );
  link.props.onClick({
    stopPropagation: () => stopped++,
    preventDefault: () => prevented++,
  });
  assert.equal(selected, "registered-mentor-id");
  assert.equal(stopped, 1);
  assert.equal(prevented, 1);
  selected = undefined;
  link.props.onClick({
    ctrlKey: true,
    stopPropagation: () => stopped++,
    preventDefault: () => prevented++,
  });
  assert.equal(selected, undefined);
  assert.equal(stopped, 2);
  assert.equal(prevented, 1);
  const html = renderToStaticMarkup(
    React.createElement(MentorPageLink, {
      onSelectMentor: props.onSelectMentor,
    }),
  );
  assert.ok(html.includes("ללא חשבון מדריך מקושר"));
  assert.ok(!html.includes("href="));
});
