package world

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// TestCurrentRoundNotFound covers the not-found acceptance criteria for
// CurrentRound: a missing worlds directory and an existing world whose rounds
// directory is missing both return ErrNotFound.
func TestCurrentRoundNotFound(t *testing.T) {
	t.Run("returns ErrNotFound when the worlds directory is missing", func(t *testing.T) {
		root := t.TempDir()
		repo := Repo{Root: root}

		_, err := repo.CurrentRound("the-boys-room")
		if !errors.Is(err, ErrNotFound) {
			t.Fatalf("CurrentRound() error = %v, want ErrNotFound", err)
		}
	})

	t.Run("returns ErrNotFound when the rounds directory is empty", func(t *testing.T) {
		root := t.TempDir()
		worldDir := filepath.Join(root, "worlds", "the-boys-room")
		roundsDir := filepath.Join(worldDir, "rounds")
		if err := os.MkdirAll(roundsDir, 0o755); err != nil {
			t.Fatalf("mkdir rounds: %v", err)
		}
		// world.yaml must exist so the lookup reaches the rounds directory check.
		writeFile(t, filepath.Join(worldDir, "world.yaml"), "id: the-boys-room\ntitle: The Boy's Room\n")

		repo := Repo{Root: root}
		_, err := repo.CurrentRound("the-boys-room")
		if !errors.Is(err, ErrNotFound) {
			t.Fatalf("CurrentRound() error = %v, want ErrNotFound", err)
		}
	})
}
