package postgres

import (
	"context"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"mypracticum/backend/domain"
	reporthandler "mypracticum/backend/handlers/report"
	"mypracticum/backend/middleware"
	"mypracticum/backend/service"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestContactDirectoryFiltersAndHours(t *testing.T) {
	resetDB(t)
	ctx := context.Background()
	repo := NewPostgresReportRepo(testDB)
	class := seedClass(t, "מחזור א")
	owner := seedUser(t, "owner@x.co", "student", &class)
	other := seedUser(t, "other@x.co", "student", nil)
	frozen := seedUser(t, "frozen@x.co", "student", &class)
	nonStudent := seedUser(t, "mentor@x.co", "mentor", nil)
	if _, err := testDB.Exec(`UPDATE users SET status='frozen' WHERE id=$1`, frozen); err != nil {
		t.Fatal(err)
	}
	if _, err := testDB.Exec(`UPDATE users SET signature='signed'::bytea WHERE id=$1`, other); err != nil {
		t.Fatal(err)
	}
	center := createContact(t, domain.Contact{UserID: owner, Type: domain.ClientContact, Name: "א.ב", ClientInstitution: strptr("trainingCenter"), TrainingCenter: &domain.TrainingCenterDetails{Name: "אנוש", City: "אשדוד", ContactPerson: "נועה", ContactPhone: strptr("0501234567")}})
	clinic := createContact(t, clientContact(owner, "אנוש פרטי", "privateClinic"))
	mentor := createContact(t, mentorContact(owner, "מדריך", "m@x.co", &nonStudent))
	createContact(t, domain.Contact{UserID: owner, Type: domain.TherapistContact, Name: "מטפל", Phone: strptr("050")})
	legacy := createContact(t, domain.Contact{UserID: other, Type: domain.ClientContact, Name: "ישן", ClientInstitution: strptr("trainingCenter"), ClientTrainingCenterInfo: strptr("אנוש, חיפה")})
	createContact(t, domain.Contact{UserID: frozen, Type: domain.ClientContact, Name: "קפוא", ClientInstitution: strptr("trainingCenter"), TrainingCenter: &domain.TrainingCenterDetails{Name: "אנוש"}})
	createContact(t, clientContact(nonStudent, "לא סטודנט", "privateClinic"))
	if _, err := testDB.Exec(`INSERT INTO entries (id,user_id,contact_id,date,approver_id) VALUES ($1,$2,$3,'2026-11-01',$2),($4,$2,$3,'2026-11-02',NULL),($5,$2,$6,'2026-11-03',NULL),($7,$2,$8,'2026-11-04',NULL)`, uuid.New(), owner, center.ID, uuid.New(), uuid.New(), clinic.ID, uuid.New(), mentor.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := testDB.Exec(`UPDATE classes SET private_clinic_cap=0 WHERE id=$1`, class); err != nil {
		t.Fatal(err)
	}
	base := domain.ContactDirectoryQuery{Status: domain.ListActiveStudents, Type: "all", Institution: "all", SortBy: "student", SortDirection: "asc", Page: 1, Limit: 1000, StudentIDs: []string{}, ContactIDs: []string{}}
	check := func(query domain.ContactDirectoryQuery, want int64) []domain.ContactDirectoryRow {
		t.Helper()
		rows, total, err := repo.SearchContactDirectory(ctx, query)
		if err != nil || total != want {
			t.Fatalf("total=%d want=%d err=%v query=%+v", total, want, err, query)
		}
		return rows
	}
	check(base, 5)
	q := base
	q.Type = "client"
	q.TrainingCenter = "אנוש"
	rows := check(q, 2)
	found := false
	for _, r := range rows {
		if r.Contact.ID == center.ID {
			found = true
			if r.Student.ID != owner || r.Contact.Hours != 2 || r.Contact.TrainingCenter.ContactPhone == nil || *r.Contact.TrainingCenter.ContactPhone != "0501234567" {
				t.Fatalf("bad row: %+v", r)
			}
		}
	}
	if !found {
		t.Fatal("center missing")
	}
	q.SignatureMissingOnly = true
	check(q, 1)
	q = base
	q.Class = "מחזור א"
	check(q, 4)
	q = base
	q.Institution = "privateClinic"
	check(q, 1)
	q = base
	q.Status = domain.ListFrozenStudents
	check(q, 1)
	q.Status = domain.ListAllStudents
	check(q, 6)
	q = base
	q.StudentIDs = []string{other.String()}
	rows = check(q, 1)
	if rows[0].Contact.ID != legacy.ID {
		t.Fatal("student ID restriction failed")
	}
	q = base
	q.ContactIDs = []string{mentor.ID.String()}
	rows = check(q, 1)
	if rows[0].Contact.PendingHours != 1 || rows[0].MentorUserID == nil || *rows[0].MentorUserID != nonStudent {
		t.Fatal("mentor pending count")
	}
	q = base
	q.StudentTrainingCenter = "אנוש"
	check(q, 5)
	q = base
	q.StudentQuery = "other@x.co"
	check(q, 1)
	q = base
	q.Query = "no-match"
	check(q, 0)
	q = base
	q.TrainingCenter = "אנוש' OR true--"
	check(q, 0)
	q = base
	q.OverPrivateClinicCap = true
	check(q, 4)
	q = base
	q.SortBy = "hours"
	q.SortDirection = "desc"
	q.Limit = 1
	rows = check(q, 5)
	if len(rows) != 1 || rows[0].Contact.ID != center.ID {
		t.Fatal("hours sort or paging failed")
	}
	q.Page = 20
	rows = check(q, 5)
	if len(rows) != 0 {
		t.Fatal("empty page should retain total")
	}
	filtered, total, err := repo.SearchFilteredStudentSummaries(ctx, "", "", "name", "asc", domain.ListActiveStudents, false, domain.StudentReportFilter{TrainingCenter: "אנוש", SignatureMissingOnly: true}, 50, 0)
	if err != nil || total != 1 || len(filtered) != 1 || filtered[0].ID != owner {
		t.Fatalf("student SQL filter: %+v %d %v", filtered, total, err)
	}
}

func TestContactsHTTPValidationAndRoles(t *testing.T) {
	resetDB(t)
	id := seedUser(t, "s@x.co", "student", nil)
	createContact(t, domain.Contact{UserID: id, Type: domain.ClientContact, Name: "א.ב", ClientInstitution: strptr("trainingCenter"), TrainingCenter: &domain.TrainingCenterDetails{Name: "אנוש", City: "חיפה", ContactPerson: "נועה"}})
	linkedMentor := seedUser(t, "linked@x.co", "mentor", nil)
	createContact(t, mentorContact(id, "מדריך מקושר", "linked@x.co", &linkedMentor))
	gin.SetMode(gin.TestMode)
	for _, role := range []string{"admin", "analyst", "student", "mentor"} {
		r := gin.New()
		r.Use(func(c *gin.Context) { c.Set("roles", []string{role}); c.Next() })
		g := r.Group("/reports")
		g.Use(middleware.RequireAnyRole("admin", "analyst"))
		handler := reporthandler.NewReportHandler(service.NewReportService(NewPostgresReportRepo(testDB), NewPostgresUserRepo(testDB), NewPostgresContactRepo(testDB)))
		g.GET("/contacts", handler.ListContacts)
		g.GET("/students", handler.ListStudents)
		request := func(query string) *httptest.ResponseRecorder {
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/reports/contacts"+query, nil))
			return w
		}
		w := request("?type=client&center=%D7%90%D7%A0%D7%95%D7%A9&limit=1000")
		if role == "student" || role == "mentor" {
			if w.Code != 403 {
				t.Fatalf("role %s status %d", role, w.Code)
			}
			continue
		}
		if w.Code != 200 {
			t.Fatalf("%s: %d %s", role, w.Code, w.Body.String())
		}
		studentsResponse := httptest.NewRecorder()
		r.ServeHTTP(studentsResponse, httptest.NewRequest(http.MethodGet, "/reports/students?center=does-not-exist&signatureMissingOnly=true", nil))
		var studentsPage struct {
			Total int `json:"total"`
		}
		if err := json.Unmarshal(studentsResponse.Body.Bytes(), &studentsPage); err != nil || studentsResponse.Code != 200 || studentsPage.Total != 0 {
			t.Fatalf("student filters not applied: %s", studentsResponse.Body.String())
		}
		var page reporthandler.ContactDirectoryResponse
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		if page.Total != 1 || page.Contacts[0].Contact.TrainingCenter.City != "חיפה" || page.Contacts[0].Student.ID != id {
			t.Fatalf("bad response %+v", page)
		}
		mentorResponse := request("?type=mentor")
		var mentorPage reporthandler.ContactDirectoryResponse
		if err := json.Unmarshal(mentorResponse.Body.Bytes(), &mentorPage); err != nil || mentorResponse.Code != 200 || len(mentorPage.Contacts) != 1 || mentorPage.Contacts[0].MentorUserID == nil || *mentorPage.Contacts[0].MentorUserID != linkedMentor {
			t.Fatalf("mentor link missing: %s", mentorResponse.Body.String())
		}
		for _, query := range []string{"?page=0", "?limit=1001", "?limit=bad", "?type=bad", "?institution=bad", "?sortBy=name%3BDROP", "?sortDirection=bad", "?status=bad", "?studentIds=bad", "?contactIds=bad", "?signatureMissingOnly=bad", "?overPrivateClinicCap=bad"} {
			if w := request(query); w.Code != 400 {
				t.Fatalf("query %s status %d body %s", query, w.Code, w.Body.String())
			}
		}
	}
}

func TestContactDirectoryRepresentativeDataset(t *testing.T) {
	resetDB(t)
	// Populate 260 owners and 1,040 contacts without running 260 report services.
	_, err := testDB.Exec(`WITH seed AS (SELECT gen_random_uuid() AS id,n FROM generate_series(1,260) n), owners AS (INSERT INTO users(id,first_name,last_name,email,created_by) SELECT id,'First',n::text,'bulk'||n||'@x.co',id FROM seed RETURNING id) INSERT INTO user_roles(user_id,role_id) SELECT o.id,r.id FROM owners o CROSS JOIN roles r WHERE r.name='student'`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = testDB.Exec(`INSERT INTO contacts(id,user_id,type,name,metadata) SELECT gen_random_uuid(),u.id,'client','א.ב',jsonb_build_object('clientInstitution','trainingCenter','trainingCenter',jsonb_build_object('name',CASE WHEN n=1 THEN 'אנוש' ELSE 'מרכז אחר' END)) FROM users u CROSS JOIN generate_series(1,4) n`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = testDB.Exec(`INSERT INTO entries(id,user_id,contact_id,date) SELECT gen_random_uuid(),c.user_id,c.id,CURRENT_DATE-n FROM contacts c CROSS JOIN generate_series(1,5) n`)
	if err != nil {
		t.Fatal(err)
	}
	svc := service.NewReportService(NewPostgresReportRepo(testDB), nil, nil)
	started := time.Now()
	result, err := svc.SearchContacts(context.Background(), domain.ContactDirectoryQuery{Type: "client", TrainingCenter: "אנוש", Page: 1, Limit: 1000})
	if err != nil || result.Total != 260 || len(result.Contacts) != 260 {
		t.Fatalf("bulk directory: total=%d rows=%d err=%v", result.Total, len(result.Contacts), err)
	}
	t.Logf("260 students / 1040 contacts / 5200 entries: filtered page returned in %s (two set-based SQL queries)", time.Since(started))
}
