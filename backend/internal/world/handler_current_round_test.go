package world

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"
)

// writeRound writes root/worlds/<worldID>/rounds/<dir>/round.yaml with body.
func writeRound(t *testing.T, root, worldID, dir, yaml string) {
	t.Helper()
	path := filepath.Join(root, "worlds", worldID, "rounds", dir, "round.yaml")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("create round dir: %v", err)
	}
	if err := os.WriteFile(path, []byte(yaml), 0o644); err != nil {
		t.Fatalf("write round.yaml: %v", err)
	}
}

// TestCurrentRoundOpenReturnsJSON covers REQ-SG17-2 through ACT-SG17-2: the
// current round endpoint answers 200 with a JSON body carrying the round status
// and its RFC3339 ends_at.
//
// Given an OPEN round ROUND-0000007 of world the-boys-room that ends at 2026-12-01T10:00:00Z
// When GET /api/v1/worlds/the-boys-room/round/current is served by Handler.CurrentRound
// Then the response is 200 with Content-Type application/json, status OPEN and ends_at 2026-12-01T10:00:00Z.
func TestCurrentRoundOpenReturnsJSON(t *testing.T) {
	root := t.TempDir()

	// CurrentRound first confirms the world exists, so its world.yaml is written
	// beside the rounds directory.
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"),
		"id: the-boys-room\ntitle: The Boys Room\n")
	writeRound(t, root, "the-boys-room", "ROUND-0000007",
		"id: ROUND-0000007\n"+
			"world: the-boys-room\n"+
			"number: 7\n"+
			"status: OPEN\n"+
			"starts_at: 2026-11-26T09:00:00Z\n"+
			"ends_at: 2026-12-01T10:00:00Z\n"+
			"base_release: 1.0.0\n")

	h := Handler{Repo: &Repo{Root: root}}
	r := chi.NewRouter()
	r.Get("/api/v1/worlds/{id}/round/current", h.CurrentRound)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/worlds/the-boys-room/round/current", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status code = %d, want %d; body = %q", rec.Code, http.StatusOK, rec.Body.String())
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type = %q, want %q", got, "application/json")
	}

	var body struct {
		Status string `json:"status"`
		EndsAt string `json:"ends_at"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response body: %v; body = %q", err, rec.Body.String())
	}
	if body.Status != "OPEN" {
		t.Errorf("status = %q, want %q", body.Status, "OPEN")
	}
	if body.EndsAt != "2026-12-01T10:00:00Z" {
		t.Errorf("ends_at = %q, want %q", body.EndsAt, "2026-12-01T10:00:00Z")
	}
}

// TestCurrentRoundMissingRoundsDirReturns404 covers REQ-SG17-3 through ACT-SG17-3:
// a known world with no rounds directory answers 404 from the current round endpoint.
//
// Given a temp root holding only worlds/the-boys-room (with its world.yaml) and no rounds directory
// When GET /api/v1/worlds/the-boys-room/round/current is served by Handler.CurrentRound
// Then the response code is 404.
func TestCurrentRoundMissingRoundsDirReturns404(t *testing.T) {
	root := t.TempDir()

	// world.yaml is written so the lookup passes the world check and reaches the
	// rounds directory check; without it the 404 would come from the world check.
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"),
		"id: the-boys-room\ntitle: The Boys Room\n")

	h := Handler{Repo: &Repo{Root: root}}
	r := chi.NewRouter()
	r.Get("/api/v1/worlds/{id}/round/current", h.CurrentRound)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/worlds/the-boys-room/round/current", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("status code = %d, want %d; body = %q", rec.Code, http.StatusNotFound, rec.Body.String())
	}
}
