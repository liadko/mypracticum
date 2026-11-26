package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/lib/pq"
	"mypracticum/backend/domain"
	"strings"
)

// Two set-based queries per page, regardless of how many students own the contacts.
const directoryCTE = `WITH hours AS (
 SELECT user_id, contact_id, count(*) AS total,
        count(*) FILTER (WHERE approver_id IS NOT NULL) AS approved,
        count(*) FILTER (WHERE approver_id IS NULL) AS pending
 FROM entries GROUP BY user_id, contact_id
), private_usage AS (
 SELECT h.user_id, sum(h.total) AS total FROM hours h JOIN contacts pc ON pc.id = h.contact_id AND pc.user_id = h.user_id
 WHERE pc.type = 'client' AND pc.metadata->>'clientInstitution' = 'privateClinic' GROUP BY h.user_id
), matching AS (
 SELECT c.id, c.type, c.name, c.metadata, c.mentor_user_id,
        u.id AS student_id, u.first_name, u.last_name, u.email, COALESCE(u.taz,'') AS taz,
        COALESCE(cl.name,'') AS class_name, u.status,
        COALESCE(NULLIF(btrim(c.metadata#>>'{trainingCenter,name}'),''), c.metadata->>'clientTrainingCenterInfo','') AS center_name,
        COALESCE(h.total,0) AS hours, COALESCE(h.approved,0) AS approved, COALESCE(h.pending,0) AS pending
 FROM contacts c JOIN users u ON u.id = c.user_id LEFT JOIN classes cl ON cl.id = u.class_id
 LEFT JOIN hours h ON h.user_id = u.id AND h.contact_id = c.id
 LEFT JOIN private_usage pu ON pu.user_id = u.id
 WHERE EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id WHERE ur.user_id = u.id AND ro.name = 'student')
 AND ($1::text = '' OR strpos(lower(concat_ws(' ',c.name,c.metadata->>'email',c.metadata->>'phone',u.first_name,u.last_name,u.email,u.taz)),lower($1)) > 0)
 AND ($2::text = '' OR concat_ws(' ',u.first_name,u.last_name) ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%' OR COALESCE(u.taz,'') ILIKE '%' || $2 || '%')
 AND ($3::text = '' OR cl.name = $3)
 AND ($4::text = 'all' OR u.status = $4)
 AND ($5::text = 'all' OR c.type = $5)
 AND ($6::text = 'all' OR (c.type = 'client' AND c.metadata->>'clientInstitution' = $6))
 AND ($7::text = '' OR (c.type = 'client' AND c.metadata->>'clientInstitution' = 'trainingCenter' AND strpos(lower(COALESCE(NULLIF(btrim(c.metadata#>>'{trainingCenter,name}'),''),c.metadata->>'clientTrainingCenterInfo','')),lower($7)) > 0))
 AND (NOT $8::boolean OR u.signature IS NULL OR octet_length(u.signature) = 0)
 AND (NOT $9::boolean OR COALESCE(pu.total,0) > COALESCE(cl.private_clinic_cap,160))
 AND (cardinality($10::uuid[]) = 0 OR u.id = ANY($10::uuid[]))
 AND (cardinality($11::uuid[]) = 0 OR c.id = ANY($11::uuid[]))
 AND ($12::text = '' OR EXISTS (SELECT 1 FROM contacts fc WHERE fc.user_id = u.id AND fc.type = 'client' AND fc.metadata->>'clientInstitution' = 'trainingCenter'
   AND strpos(lower(COALESCE(NULLIF(btrim(fc.metadata#>>'{trainingCenter,name}'),''),fc.metadata->>'clientTrainingCenterInfo','')),lower($12)) > 0))
)
`

func (r *PostgresReportRepo) SearchContactDirectory(ctx context.Context, query domain.ContactDirectoryQuery) ([]domain.ContactDirectoryRow, int64, error) {
	sort, ok := map[string]string{"student": "first_name || ' ' || last_name", "name": "name", "center": "center_name", "hours": "hours"}[query.SortBy]
	if !ok || (query.SortDirection != "asc" && query.SortDirection != "desc") {
		return nil, 0, fmt.Errorf("invalid contact directory sort")
	}
	args := []any{query.Query, query.StudentQuery, query.Class, string(query.Status), query.Type, query.Institution, query.TrainingCenter, query.SignatureMissingOnly, query.OverPrivateClinicCap, pq.Array(query.StudentIDs), pq.Array(query.ContactIDs), query.StudentTrainingCenter}
	var total int64
	if err := r.db.QueryRowContext(ctx, directoryCTE+`SELECT count(*) FROM matching`, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count report contacts: %w", err)
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := r.db.QueryContext(ctx, directoryCTE+`SELECT id,type,name,metadata,mentor_user_id,student_id,first_name,last_name,email,taz,class_name,status,hours,approved,pending FROM matching ORDER BY `+sort+` `+strings.ToUpper(query.SortDirection)+`, student_id, id LIMIT $13 OFFSET $14`, args...)
	if err != nil {
		return nil, 0, fmt.Errorf("search report contacts: %w", err)
	}
	defer rows.Close()
	out := make([]domain.ContactDirectoryRow, 0)
	for rows.Next() {
		var row domain.ContactDirectoryRow
		var metadata []byte
		if err := rows.Scan(&row.Contact.ID, &row.Contact.Type, &row.Contact.Name, &metadata, &row.MentorUserID, &row.Student.ID, &row.Student.FirstName, &row.Student.LastName, &row.Student.Email, &row.Student.Taz, &row.Student.Class, &row.Student.Status, &row.Contact.Hours, &row.Contact.ApprovedHours, &row.Contact.PendingHours); err != nil {
			return nil, 0, err
		}
		var details contactMetadata
		if err := json.Unmarshal(metadata, &details); err != nil {
			return nil, 0, err
		}
		value := func(v *string) string {
			if v == nil {
				return ""
			}
			return *v
		}
		row.Contact.Email = value(details.Email)
		row.Contact.Phone = value(details.Phone)
		row.Contact.Specialty = value(details.Specialty)
		row.Contact.ClientInstitution = value(details.ClientInstitution)
		row.Contact.ClientTrainingCenterInfo = value(details.ClientTrainingCenterInfo)
		row.Contact.TrainingCenter = details.TrainingCenter
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}
