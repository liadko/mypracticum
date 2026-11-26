package service

import (
	"context"
	"log"
	"mypracticum/backend/domain"
	"strings"
	"time"
)

func (s *ReportService) SearchContacts(ctx context.Context, query domain.ContactDirectoryQuery) (domain.ContactDirectoryPage, error) {
	started := time.Now()
	query.Query = strings.TrimSpace(query.Query)
	query.StudentQuery = strings.TrimSpace(query.StudentQuery)
	query.Class = strings.TrimSpace(query.Class)
	query.TrainingCenter = strings.TrimSpace(query.TrainingCenter)
	query.StudentTrainingCenter = strings.TrimSpace(query.StudentTrainingCenter)
	if query.Type == "" {
		query.Type = "all"
	}
	if query.Institution == "" {
		query.Institution = "all"
	}
	if query.Status == "" {
		query.Status = domain.ListActiveStudents
	}
	if query.SortBy == "" {
		query.SortBy = "student"
	}
	if query.SortDirection == "" {
		query.SortDirection = "asc"
	}
	if query.Page < 1 || query.Page > 1_000_000 || query.Limit < 1 || query.Limit > 1000 {
		return domain.ContactDirectoryPage{}, ValidationError("invalid pagination")
	}
	if query.Type != "all" && query.Type != "client" && query.Type != "mentor" && query.Type != "therapist" {
		return domain.ContactDirectoryPage{}, ValidationError("invalid contact type")
	}
	if query.Institution != "all" && query.Institution != "privateClinic" && query.Institution != "trainingCenter" {
		return domain.ContactDirectoryPage{}, ValidationError("invalid client institution")
	}
	if query.SortBy != "student" && query.SortBy != "name" && query.SortBy != "center" && query.SortBy != "hours" {
		return domain.ContactDirectoryPage{}, ValidationError("invalid sort field")
	}
	if query.SortDirection != "asc" && query.SortDirection != "desc" {
		return domain.ContactDirectoryPage{}, ValidationError("invalid sort direction")
	}
	// Empty arrays mean no ID restriction, not SQL NULL arrays.
	if query.StudentIDs == nil {
		query.StudentIDs = []string{}
	}
	if query.ContactIDs == nil {
		query.ContactIDs = []string{}
	}
	contacts, total, err := s.reportRepo.SearchContactDirectory(ctx, query)
	if err != nil {
		return domain.ContactDirectoryPage{}, DBError{Err: err}
	}
	log.Printf("[reports] contacts type=%s page=%d limit=%d center=%t returned=%d total=%d elapsed=%s", query.Type, query.Page, query.Limit, query.TrainingCenter != "", len(contacts), total, time.Since(started))
	return domain.ContactDirectoryPage{Contacts: contacts, Total: total, Page: query.Page, Limit: query.Limit, TotalPages: int((total + int64(query.Limit) - 1) / int64(query.Limit))}, nil
}
