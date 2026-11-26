# Dashboard contact reports

`GET /api/v1/reports/contacts` is read-only and restricted to admins and analysts.
It queries contacts and their student owners directly; it does not load individual
student reports. Each page uses two set-based SQL queries (count and data).

Parameters:

- `page` (default 1), `limit` (default 50, maximum 1000).
- `type`: `all`, `client`, `mentor`, `therapist`.
- `institution`: `all`, `trainingCenter`, `privateClinic`.
- `query`: contact name/email/phone or student name/email/identity number.
- `center`: case-insensitive substring of a training-center name; returns only
  matching client contacts. Structured center names take precedence over legacy names.
- `studentQuery`, `class`, `status` (`active` default, `frozen`, `all`): owner filters.
- `studentCenter`: owner has at least one client at this center; returns all
  contact types for those owners. Used when exporting contacts from the students view.
- `signatureMissingOnly`, `overPrivateClinicCap`: boolean owner filters.
- `studentIds`, `contactIds`: comma-separated UUIDs, maximum 1000 IDs per parameter.
- `sortBy`: `student` (default), `name`, `center`, `hours`; `sortDirection`: `asc` or `desc`.

Response: `{ contacts: [{ student, contact, mentorUserId? }], total, page, limit, totalPages }`.
`mentorUserId` identifies the linked registered mentor account, when present.
Each contact includes structured training-center details and submitted hour counts.
Manual entries have no contact association and are not included in these counts.

The existing students endpoint also accepts `center` and `signatureMissingOnly`.
Filtering happens before pagination, including totals and student Excel exports.
Contact Excel exports request pages of 1000 contacts, retaining the current filters;
current-page exports use displayed contact rows or a bulk student-ID restriction.
No database migration is required.
