package domain

import "github.com/google/uuid"

// StudentReportFilter is evaluated in SQL, including when exporting contacts.
type StudentReportFilter struct {
	TrainingCenter       string
	SignatureMissingOnly bool
}

type ContactDirectoryQuery struct {
	StudentTrainingCenter string
	Query                 string
	StudentQuery          string
	Class                 string
	Status                StudentStatusFilter
	Type                  string
	Institution           string
	TrainingCenter        string
	SignatureMissingOnly  bool
	OverPrivateClinicCap  bool
	StudentIDs            []string
	ContactIDs            []string
	SortBy                string
	SortDirection         string
	Page                  int
	Limit                 int
}

type ContactDirectoryRow struct {
	MentorUserID *uuid.UUID
	Student      StudentSummary
	Contact      ReportContact
}

type ContactDirectoryPage struct {
	Contacts   []ContactDirectoryRow
	Total      int64
	Page       int
	Limit      int
	TotalPages int
}
