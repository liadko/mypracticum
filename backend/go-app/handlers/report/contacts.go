package report

import (
	"errors"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"log"
	"mypracticum/backend/domain"
	"mypracticum/backend/service"
	"net/http"
	"strconv"
	"strings"
)

type ContactStudentResponse struct {
	ID        uuid.UUID `json:"id"`
	FirstName string    `json:"firstName"`
	LastName  string    `json:"lastName"`
	Email     string    `json:"email"`
	Taz       string    `json:"taz"`
	Class     string    `json:"class"`
	Status    string    `json:"status"`
}
type DirectoryContactResponse struct {
	MentorUserID *uuid.UUID             `json:"mentorUserId,omitempty"`
	Student      ContactStudentResponse `json:"student"`
	Contact      ContactResponse        `json:"contact"`
}
type ContactDirectoryResponse struct {
	Contacts   []DirectoryContactResponse `json:"contacts"`
	Total      int64                      `json:"total"`
	Page       int                        `json:"page"`
	Limit      int                        `json:"limit"`
	TotalPages int                        `json:"totalPages"`
}

func (h *ReportHandler) ListContacts(ctx *gin.Context) {
	page, limit := 1, 50
	var err error
	if raw := ctx.Query("page"); raw != "" {
		page, err = strconv.Atoi(raw)
		if err != nil {
			ctx.JSON(400, gin.H{"error": "invalid page"})
			return
		}
	}
	if raw := ctx.Query("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
		if err != nil {
			ctx.JSON(400, gin.H{"error": "invalid limit"})
			return
		}
	}
	status, err := domain.ParseStudentStatusFilter(ctx.Query("status"), ctx.Query("includeFrozen") == "true")
	if err != nil {
		ctx.JSON(400, gin.H{"error": err.Error()})
		return
	}
	parseIDs := func(raw string) ([]string, error) {
		out := []string{}
		if raw == "" {
			return out, nil
		}
		parts := strings.Split(raw, ",")
		if len(parts) > 1000 {
			return nil, errors.New("too many IDs")
		}
		for _, part := range parts {
			id, err := uuid.Parse(strings.TrimSpace(part))
			if err != nil {
				return nil, errors.New("invalid ID")
			}
			out = append(out, id.String())
		}
		return out, nil
	}
	studentIDs, err := parseIDs(ctx.Query("studentIds"))
	if err != nil {
		ctx.JSON(400, gin.H{"error": err.Error()})
		return
	}
	contactIDs, err := parseIDs(ctx.Query("contactIds"))
	if err != nil {
		ctx.JSON(400, gin.H{"error": err.Error()})
		return
	}
	missing, over := false, false
	for key, target := range map[string]*bool{"signatureMissingOnly": &missing, "overPrivateClinicCap": &over} {
		if raw := ctx.Query(key); raw != "" {
			value, err := strconv.ParseBool(raw)
			if err != nil {
				ctx.JSON(400, gin.H{"error": "invalid boolean filter"})
				return
			}
			*target = value
		}
	}
	result, err := h.svc.SearchContacts(ctx.Request.Context(), domain.ContactDirectoryQuery{Query: ctx.Query("query"), StudentQuery: ctx.Query("studentQuery"), StudentTrainingCenter: ctx.Query("studentCenter"), Class: ctx.Query("class"), Status: status, Type: ctx.Query("type"), Institution: ctx.Query("institution"), TrainingCenter: ctx.Query("center"), SignatureMissingOnly: missing, OverPrivateClinicCap: over, StudentIDs: studentIDs, ContactIDs: contactIDs, SortBy: ctx.Query("sortBy"), SortDirection: ctx.Query("sortDirection"), Page: page, Limit: limit})
	if err != nil {
		var validation service.ValidationError
		if errors.As(err, &validation) {
			ctx.JSON(400, gin.H{"error": err.Error()})
		} else {
			log.Printf("[reports] contacts failed: %v", err)
			ctx.JSON(500, gin.H{"error": "failed to list contacts"})
		}
		return
	}
	response := ContactDirectoryResponse{Contacts: make([]DirectoryContactResponse, 0, len(result.Contacts)), Total: result.Total, Page: result.Page, Limit: result.Limit, TotalPages: result.TotalPages}
	for _, row := range result.Contacts {
		s, c := row.Student, row.Contact
		response.Contacts = append(response.Contacts, DirectoryContactResponse{MentorUserID: row.MentorUserID, Student: ContactStudentResponse{ID: s.ID, FirstName: s.FirstName, LastName: s.LastName, Email: s.Email, Taz: s.Taz, Class: s.Class, Status: string(s.Status)}, Contact: ContactResponse{ID: c.ID, Type: string(c.Type), Name: c.Name, Email: c.Email, Phone: c.Phone, Specialty: c.Specialty, ClientInstitution: c.ClientInstitution, ClientTrainingCenterInfo: c.ClientTrainingCenterInfo, TrainingCenter: c.TrainingCenter, Hours: c.Hours, ApprovedHours: c.ApprovedHours, PendingHours: c.PendingHours}})
	}
	ctx.JSON(http.StatusOK, response)
}
