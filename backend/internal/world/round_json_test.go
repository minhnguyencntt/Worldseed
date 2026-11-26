package world

import (
	"encoding/json"
	"testing"
	"time"
)

// TestRoundJSONKeys verifies that Round encodes Status and EndsAt under the
// snake_case JSON keys "status" and "ends_at", and not under the Go field names.
func TestRoundJSONKeys(t *testing.T) {
	b, err := json.Marshal(Round{Status: "OPEN", EndsAt: time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)})
	if err != nil {
		t.Fatalf("json.Marshal: %v", err)
	}

	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}

	if got := m["status"]; got != "OPEN" {
		t.Errorf("status = %v, want %q", got, "OPEN")
	}
	if got := m["ends_at"]; got != "2026-12-01T10:00:00Z" {
		t.Errorf("ends_at = %v, want %q", got, "2026-12-01T10:00:00Z")
	}
	if _, ok := m["Status"]; ok {
		t.Errorf("unexpected Go-named key %q in JSON output", "Status")
	}
	if _, ok := m["EndsAt"]; ok {
		t.Errorf("unexpected Go-named key %q in JSON output", "EndsAt")
	}
}
