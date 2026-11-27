// Each click-to-walk takes a new sequence number; a walk that completes after a later click or a cancel does nothing.
export interface BoyWalkSession {
  seq: number;
}
