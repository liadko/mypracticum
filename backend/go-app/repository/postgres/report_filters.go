package postgres

import (
	"context"
	"mypracticum/backend/domain"
	"strings"
)

func (r *PostgresReportRepo) SearchStudentSummaries(ctx context.Context, query, classFilter, sortBy, sortDirection string, status domain.StudentStatusFilter, overCap bool, limit, offset int) ([]domain.StudentSummary, int64, error) {
	return r.SearchFilteredStudentSummaries(ctx, query, classFilter, sortBy, sortDirection, status, overCap, domain.StudentReportFilter{}, limit, offset)
}

func studentExtraWhere(center, signature string) string {
	return strings.NewReplacer("CENTER_PARAM", center, "SIGNATURE_PARAM", signature).Replace(`
 AND (CENTER_PARAM::text = '' OR EXISTS (
     SELECT 1 FROM contacts fc WHERE fc.user_id = u.id AND fc.type = 'client'
       AND fc.metadata->>'clientInstitution' = 'trainingCenter'
       AND strpos(lower(COALESCE(NULLIF(btrim(fc.metadata#>>'{trainingCenter,name}'), ''), fc.metadata->>'clientTrainingCenterInfo', '')), lower(CENTER_PARAM)) > 0
 ))
 AND (NOT SIGNATURE_PARAM::boolean OR u.signature IS NULL OR octet_length(u.signature) = 0)
`)
}
