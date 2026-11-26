package world

import (
	"errors"
	"fmt"
	"path/filepath"
	"testing"
)

// layoutRoundYAML builds a round.yaml body with the fields CurrentRound decodes.
func layoutRoundYAML(id, world string, number int, status string) string {
	return fmt.Sprintf("id: %s\nworld: %s\nnumber: %d\nstatus: %s\n", id, world, number, status)
}

// TestCurrentRoundWorldsLayout covers CurrentRound reading rounds from
// Root/worlds/<id>/rounds and choosing the highest-numbered round.
//
// Given rounds 2 and 7 exist under worlds/the-boys-room/rounds
// When the current round of the-boys-room is requested
// Then round 7 is returned, and with only the old root/rounds layout present
// the call reports ErrNotFound.
func TestCurrentRoundWorldsLayout(t *testing.T) {
	t.Run("returns the highest-numbered round under worlds/<id>/rounds", func(t *testing.T) {
		root := t.TempDir()
		repo := Repo{Root: root}

		writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "world.yaml"), "id: the-boys-room\ntitle: The Boys Room\n")
		writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "rounds", "ROUND-0000002", "round.yaml"),
			layoutRoundYAML("ROUND-0000002", "the-boys-room", 2, "OPEN"))
		writeFile(t, filepath.Join(root, "worlds", "the-boys-room", "rounds", "ROUND-0000007", "round.yaml"),
			layoutRoundYAML("ROUND-0000007", "the-boys-room", 7, "OPEN"))

		got, err := repo.CurrentRound("the-boys-room")
		if err != nil {
			t.Fatalf("CurrentRound(the-boys-room) error = %v, want nil", err)
		}
		if got.Number != 7 {
			t.Errorf("CurrentRound Number = %d, want 7", got.Number)
		}
		if got.ID != "ROUND-0000007" {
			t.Errorf("CurrentRound ID = %q, want ROUND-0000007", got.ID)
		}
	})

	t.Run("ignores the old root/rounds layout and reports ErrNotFound", func(t *testing.T) {
		root := t.TempDir()
		repo := Repo{Root: root}

		writeFile(t, filepath.Join(root, "rounds", "ROUND-0000001", "round.yaml"),
			layoutRoundYAML("ROUND-0000001", "the-boys-room", 1, "OPEN"))

		_, err := repo.CurrentRound("the-boys-room")
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("CurrentRound(the-boys-room) error = %v, want ErrNotFound", err)
		}
	})
}
