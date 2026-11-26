package world_test

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/worldseed/storyforge/backend/internal/round"
	"github.com/worldseed/storyforge/backend/internal/world"
)

// TestCurrentRoundReadsSavedRound covers REQ-SG14-1: a round written by
// round.FileStore.Save is read back by world.Repo.CurrentRound with the same
// id, number and status.
//
// Given a round ROUND-0000001 of world w1 saved with status OPEN by FileStore.Save
// When CurrentRound is requested for w1
// Then the returned round has the saved id, number and status.
func TestCurrentRoundReadsSavedRound(t *testing.T) {
	root := t.TempDir()

	// CurrentRound first confirms the world exists, so the world metadata is
	// written beside the rounds directory that Save creates.
	if err := os.MkdirAll(filepath.Join(root, "worlds", "w1"), 0o755); err != nil {
		t.Fatalf("create world dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, "worlds", "w1", "world.yaml"),
		[]byte("id: w1\ntitle: World One\n"), 0o644); err != nil {
		t.Fatalf("write world.yaml: %v", err)
	}

	startsAt := time.Date(2026, 11, 26, 9, 0, 0, 0, time.UTC)
	endsAt := time.Date(2026, 11, 26, 21, 0, 0, 0, time.UTC)
	saved := round.Round{
		ID:          "ROUND-0000001",
		WorldID:     "w1",
		Number:      1,
		Status:      round.StatusOpen,
		StartsAt:    startsAt,
		EndsAt:      endsAt,
		BaseRelease: "1.0.0",
	}

	store := round.FileStore{Root: root}
	if err := store.Save(saved); err != nil {
		t.Fatalf("FileStore.Save() error = %v, want nil", err)
	}

	repo := world.Repo{Root: root}
	got, err := repo.CurrentRound("w1")
	if err != nil {
		t.Fatalf("CurrentRound(w1) error = %v, want nil", err)
	}

	if got.ID != saved.ID {
		t.Errorf("CurrentRound ID = %q, want %q", got.ID, saved.ID)
	}
	if got.Number != saved.Number {
		t.Errorf("CurrentRound Number = %d, want %d", got.Number, saved.Number)
	}
	if got.Status != string(saved.Status) {
		t.Errorf("CurrentRound Status = %q, want %q", got.Status, string(saved.Status))
	}
}
