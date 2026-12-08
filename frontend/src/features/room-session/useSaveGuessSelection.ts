import { useEffect } from "react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { ApiError, publicApi } from "@/shared/api/client";
import type { LatLng } from "@/shared/types/game";

const saveErrorMessage = "Couldn’t save your pin. Move it again or press Submit Guess to retry.";

/** Save pins as they move so the server can score them on its own deadline. */
export function useSaveGuessSelection() {
  const token = useSessionStore((state) => state.sessionToken);
  const roomId = useRoomStore((state) => state.room?.id);
  const roundId = useRoomStore((state) => state.room?.match?.current_round?.round_id);
  const status = useRoomStore((state) => state.room?.match?.status);

  useEffect(() => {
    if (!token || !roomId || !roundId || status !== "ROUND_ACTIVE") return;
    let active = true;
    let saving = false;
    let queued: LatLng | null = null;

    async function flush() {
      if (saving) return;
      saving = true;
      while (active && queued) {
        const guess = queued;
        queued = null;
        try {
          await publicApi.saveGuessSelection(token!, roomId!, roundId!, guess.lat, guess.lng);
          const current = useRoomStore.getState();
          if (active && current.errorBanner === saveErrorMessage) current.setErrorBanner(null);
        } catch (error) {
          const current = useRoomStore.getState();
          const closed = error instanceof ApiError && ["ROUND_CLOSED", "DUPLICATE_GUESS", "INVALID_STATE_TRANSITION"].includes(error.code);
          if (active && !queued && current.room?.match?.status === "ROUND_ACTIVE" && !current.hasSubmittedGuess && !closed) {
            current.setErrorBanner(saveErrorMessage);
          }
        }
      }
      saving = false;
    }

    function saveLatest() {
      const state = useRoomStore.getState();
      if (state.hasSubmittedGuess || state.room?.match?.status !== "ROUND_ACTIVE") { queued = null; return; }
      if (state.room?.match?.current_round?.round_id !== roundId || !state.pendingGuess) return;
      queued = state.pendingGuess;
      void flush();
    }

    // Subscribe immediately: even a pin placed just before navigation is sent.
    const unsubscribe = useRoomStore.subscribe((state, previous) => {
      if (state.pendingGuess !== previous.pendingGuess || state.hasSubmittedGuess !== previous.hasSubmittedGuess) saveLatest();
    });
    saveLatest();
    return () => { active = false; queued = null; unsubscribe(); };
  }, [roomId, roundId, status, token]);
}
