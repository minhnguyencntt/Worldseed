package world

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"
)

// writeFile creates path (and its parent directories) under t.TempDir with body.
func writeFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir %s: %v", filepath.Dir(path), err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

const theBoysRoomYAML = "id: the-boys-room\ntitle: The Boys Room\n"

// writeStoreRound writes <root>/worlds/<worldID>/rounds/<dir>/round.yaml from r,
// using RoundsDir so fixtures follow the store layout that CurrentRound reads.
func writeStoreRound(t *testing.T, root, worldID, dir string, r Round) {
	t.Helper()
	base, err := RoundsDir(root, worldID)
	if err != nil {
		t.Fatal(err)
	}
	d := filepath.Join(base, dir)
	if err := os.MkdirAll(d, 0o755); err != nil {
		t.Fatal(err)
	}
	b, err := yaml.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(d, "round.yaml"), b, 0o644); err != nil {
		t.Fatal(err)
	}
}

// Given round fixtures 2 and 7 written with the store helper under worlds/the-boys-room/rounds
// When the current round of the-boys-room is requested
// Then round 7 is returned with its id, and no top-level rounds folder exists under the root.
func TestCurrentRoundFixturesUseStoreLayout(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"), theBoysRoomYAML)
	starts := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	ends := time.Date(2026, 1, 8, 0, 0, 0, 0, time.UTC)
	writeStoreRound(t, root, "the-boys-room", "r2", Round{
		ID: "ROUND-0000002", Number: 2, Status: "closed", StartsAt: starts, EndsAt: ends,
	})
	writeStoreRound(t, root, "the-boys-room", "r7", Round{
		ID: "ROUND-0000007", Number: 7, Status: "open", StartsAt: starts, EndsAt: ends,
	})

	repo := Repo{Root: root}
	got, err := repo.CurrentRound("the-boys-room")
	if err != nil {
		t.Fatalf("CurrentRound(the-boys-room) error = %v, want nil", err)
	}
	if got.Number != 7 {
		t.Errorf("Number = %d, want 7", got.Number)
	}
	if got.ID != "ROUND-0000007" {
		t.Errorf("ID = %q, want ROUND-0000007", got.ID)
	}

	if _, err := os.Stat(filepath.Join(root, "rounds")); !os.IsNotExist(err) {
		t.Errorf("top-level rounds folder: stat error = %v, want not-exist", err)
	}
}

// Given a repository with one world on disk
// When the worlds are listed and one is fetched by id
// Then the world is returned and unknown or unsafe ids are ErrNotFound.
func TestList_And_Get(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"), theBoysRoomYAML)
	repo := &Repo{Root: root, ContentDir: root}

	worlds, err := repo.List()
	if err != nil {
		t.Fatalf("List: unexpected error: %v", err)
	}
	if len(worlds) != 1 || worlds[0].ID != "the-boys-room" {
		t.Fatalf("List = %+v, want [the-boys-room]", worlds)
	}

	got, err := repo.Get("the-boys-room")
	if err != nil {
		t.Fatalf("Get(the-boys-room): unexpected error: %v", err)
	}
	if got.ID != "the-boys-room" || got.Title != "The Boys Room" {
		t.Fatalf("Get(the-boys-room) = %+v, want id and title from world.yaml", got)
	}

	if _, err := repo.Get("missing"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get(missing) error = %v, want ErrNotFound", err)
	}
	if _, err := repo.Get("../x"); !errors.Is(err, ErrNotFound) {
		t.Errorf("Get(../x) error = %v, want ErrNotFound", err)
	}
}

// Given two rounds on disk, round 1 and round 2, under a known world
// When the current round is requested for that world
// Then the round with the highest number is returned with its status and parsed times.
func TestCurrentRound_HighestNumber(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"), theBoysRoomYAML)
	writeStoreRound(t, root, "the-boys-room", "round-0000001", Round{
		ID: "round-0000001", Number: 1, Status: "closed",
		StartsAt: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		EndsAt:   time.Date(2026, 1, 8, 0, 0, 0, 0, time.UTC),
	})
	writeStoreRound(t, root, "the-boys-room", "round-0000002", Round{
		ID: "round-0000002", Number: 2, Status: "open",
		StartsAt: time.Date(2026, 1, 8, 0, 0, 0, 0, time.UTC),
		EndsAt:   time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC),
	})
	repo := &Repo{Root: root, ContentDir: root}

	round, err := repo.CurrentRound("the-boys-room")
	if err != nil {
		t.Fatalf("CurrentRound: unexpected error: %v", err)
	}
	if round.Number != 2 {
		t.Errorf("Number = %d, want 2", round.Number)
	}
	if round.ID != "round-0000002" {
		t.Errorf("ID = %q, want round-0000002", round.ID)
	}
	if round.Status != "open" {
		t.Errorf("Status = %q, want open", round.Status)
	}
	wantStart := time.Date(2026, 1, 8, 0, 0, 0, 0, time.UTC)
	wantEnd := time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC)
	if !round.StartsAt.Equal(wantStart) {
		t.Errorf("StartsAt = %v, want %v", round.StartsAt, wantStart)
	}
	if !round.EndsAt.Equal(wantEnd) {
		t.Errorf("EndsAt = %v, want %v", round.EndsAt, wantEnd)
	}
}

// Given a world with a game scene and a round on disk
// When the list, get, game and current-round endpoints are requested through chi
// Then each known route responds 200 with JSON, and an unknown world id responds 404.
func TestHandlers_StatusAndJSON(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"), theBoysRoomYAML)
	writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "scenes", "001-intro.yaml"),
		"id: intro\ntitle: Intro\n")
	writeStoreRound(t, root, "the-boys-room", "round-0000001", Round{
		ID: "round-0000001", Number: 1, Status: "open",
		StartsAt: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		EndsAt:   time.Date(2026, 1, 8, 0, 0, 0, 0, time.UTC),
	})

	// Game reads world and scene content from ContentDir; here both point at root.
	repo := &Repo{Root: root, ContentDir: root}
	h := &Handler{Repo: repo}

	r := chi.NewRouter()
	r.Get("/worlds", h.List)
	r.Get("/worlds/{id}", h.Get)
	r.Get("/worlds/{id}/game", h.Game)
	r.Get("/worlds/{id}/round/current", h.CurrentRound)

	cases := []struct {
		name string
		path string
	}{
		{"list worlds", "/worlds"},
		{"get world", "/worlds/the-boys-room"},
		{"game content", "/worlds/the-boys-room/game"},
		{"current round", "/worlds/the-boys-room/round/current"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.path, nil))

			if rec.Code != http.StatusOK {
				t.Fatalf("GET %s status = %d, want 200; body=%q", tc.path, rec.Code, rec.Body.String())
			}
			if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
				t.Errorf("GET %s Content-Type = %q, want application/json", tc.path, ct)
			}
			var v any
			if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
				t.Errorf("GET %s body is not valid JSON: %v; body=%q", tc.path, err, rec.Body.String())
			}
		})
	}

	t.Run("unknown world id is 404", func(t *testing.T) {
		for _, path := range []string{
			"/worlds/missing",
			"/worlds/missing/game",
			"/worlds/missing/round/current",
		} {
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
			if rec.Code != http.StatusNotFound {
				t.Errorf("GET %s status = %d, want 404", path, rec.Code)
			}
		}
	})
}

// Given a rounds directory with round 2 and an empty sibling directory ROUND-0000003 that has no round.yaml
// When the current round is requested for that world
// Then the sibling directory is skipped and round 2 is returned with a nil error.
func TestCurrentRoundSkipsDirWithoutRoundYaml(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")
	writeFile(t, filepath.Join(root, "worlds", "w1", "rounds", "ROUND-0000002", "round.yaml"),
		"id: ROUND-0000002\nworld: w1\nnumber: 2\nstatus: OPEN\n")
	if err := os.MkdirAll(filepath.Join(root, "worlds", "w1", "rounds", "ROUND-0000003"), 0o755); err != nil {
		t.Fatalf("mkdir ROUND-0000003: %v", err)
	}
	repo := &Repo{Root: root}

	round, err := repo.CurrentRound("w1")
	if err != nil {
		t.Fatalf("CurrentRound(w1): unexpected error: %v", err)
	}
	if round.Number != 2 {
		t.Errorf("Number = %d, want 2", round.Number)
	}
	if round.ID != "ROUND-0000002" {
		t.Errorf("ID = %q, want ROUND-0000002", round.ID)
	}
}

// Given a rounds directory whose only entries are two empty directories without round.yaml
// When the current round is requested for that world
// Then ErrNotFound is returned.
func TestCurrentRoundNotFoundWhenOnlyDirsWithoutRoundYaml(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")
	for _, d := range []string{"ROUND-0000001", "ROUND-0000002"} {
		if err := os.MkdirAll(filepath.Join(root, "worlds", "w1", "rounds", d), 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", d, err)
		}
	}
	repo := &Repo{Root: root}

	_, err := repo.CurrentRound("w1")
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("CurrentRound(w1) error = %v, want ErrNotFound", err)
	}
}

// writeRoundYAML writes path/round.yaml in the shape round.FileStore.Save writes:
// keys id, world, number, status, starts_at, ends_at and base_release. The world
// key is fixed to w1, the world used by the CurrentRound tests in this file.
func writeRoundYAML(t *testing.T, path, id string, number int, status string) {
	t.Helper()
	if err := os.MkdirAll(path, 0o755); err != nil {
		t.Fatalf("mkdir %s: %v", path, err)
	}
	body := fmt.Sprintf(
		"id: %s\nworld: w1\nnumber: %d\nstatus: %s\n"+
			"starts_at: 2026-01-01T00:00:00Z\nends_at: 2026-01-08T00:00:00Z\n"+
			"base_release: 1.0.0\n",
		id, number, status)
	writeFile(t, filepath.Join(path, "round.yaml"), body)
}

// Given worlds/w1 has rounds numbered 2 and 7 under worlds/w1/rounds
// When the current round of w1 is requested
// Then the round numbered 7 is returned with its id, and the error is nil.
func TestCurrentRoundPicksHighestNumberFromWorldsRounds(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")
	roundsDir := filepath.Join(root, "worlds", "w1", "rounds")
	writeRoundYAML(t, filepath.Join(roundsDir, "ROUND-0000002"), "ROUND-0000002", 2, "OPEN")
	writeRoundYAML(t, filepath.Join(roundsDir, "ROUND-0000007"), "ROUND-0000007", 7, "OPEN")

	repo := Repo{Root: root}
	round, err := repo.CurrentRound("w1")
	if err != nil {
		t.Fatalf("CurrentRound(w1) error = %v, want nil", err)
	}
	if round.Number != 7 {
		t.Errorf("CurrentRound(w1) Number = %d, want 7", round.Number)
	}
	if round.ID != "ROUND-0000007" {
		t.Errorf("CurrentRound(w1) ID = %q, want ROUND-0000007", round.ID)
	}
}

// Given worlds/w1 has world.yaml but no rounds directory
// When the current round of w1 is requested
// Then ErrNotFound is returned.
func TestCurrentRoundReturnsNotFoundWithoutWorldRoundsDir(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")

	repo := Repo{Root: root}
	_, err := repo.CurrentRound("w1")
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("CurrentRound(w1) error = %v, want ErrNotFound", err)
	}
}

// Given a valid round numbered 9 under Root/rounds/ROUND-0000009 and no worlds/w1/rounds
// When the current round of w1 is requested
// Then ErrNotFound is returned. The round file is unreadable (mode 0000), so any
// attempt to open it would fail with a permission error instead of ErrNotFound.
func TestCurrentRoundIgnoresRootRoundsDirectory(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")
	roundDir := filepath.Join(root, "rounds", "ROUND-0000009")
	writeRoundYAML(t, roundDir, "ROUND-0000009", 9, "OPEN")
	path := filepath.Join(roundDir, "round.yaml")
	if err := os.Chmod(path, 0o000); err != nil {
		t.Fatalf("chmod %s: %v", path, err)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0o644) })

	repo := Repo{Root: root}
	_, err := repo.CurrentRound("w1")
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("CurrentRound(w1) error = %v, want ErrNotFound", err)
	}
}

// Given round 2 under worlds/w1/rounds and round 9 under Root/rounds
// When the current round of w1 is requested
// Then the worlds round numbered 2 is returned, not the root round numbered 9.
func TestCurrentRoundReadsOnlyWorldRoundsWhenBothExist(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "worlds", "w1", "world.yaml"), "id: w1\ntitle: World One\n")
	writeRoundYAML(t, filepath.Join(root, "worlds", "w1", "rounds", "ROUND-0000002"), "ROUND-0000002", 2, "OPEN")
	writeRoundYAML(t, filepath.Join(root, "rounds", "ROUND-0000009"), "ROUND-0000009", 9, "OPEN")

	repo := Repo{Root: root}
	round, err := repo.CurrentRound("w1")
	if err != nil {
		t.Fatalf("CurrentRound(w1) error = %v, want nil", err)
	}
	if round.Number != 2 {
		t.Errorf("CurrentRound(w1) Number = %d, want 2", round.Number)
	}
	if round.ID != "ROUND-0000002" {
		t.Errorf("CurrentRound(w1) ID = %q, want ROUND-0000002", round.ID)
	}
}
