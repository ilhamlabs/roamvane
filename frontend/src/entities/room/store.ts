import { create } from "zustand";
import type { WsConnectionState } from "@/shared/api/wsClient";
import type { LatLng, MatchStanding, RoomSnapshot, RoundResult } from "@/shared/types/game";

interface RoomStoreState {
  room: RoomSnapshot | null;
  wsState: WsConnectionState;
  pendingGuess: LatLng | null;
  hasSubmittedGuess: boolean;
  lastRoundResult: RoundResult | null;
  matchStandings: MatchStanding[] | null;
  winnerPlayerId: string | null;
  errorBanner: string | null;
  setRoom: (room: RoomSnapshot | null) => void;
  setWsState: (wsState: WsConnectionState) => void;
  setPendingGuess: (coords: LatLng | null) => void;
  setHasSubmittedGuess: (submitted: boolean) => void;
  setRoundResult: (result: RoundResult | null) => void;
  setMatchFinished: (standings: MatchStanding[], winnerPlayerId: string | null) => void;
  setErrorBanner: (msg: string | null) => void;
  resetMatchUi: () => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  room: null,
  wsState: "disconnected",
  pendingGuess: null,
  hasSubmittedGuess: false,
  lastRoundResult: null,
  matchStandings: null,
  winnerPlayerId: null,
  errorBanner: null,

  setRoom: (room) =>
    set((state) => {
      if (room && state.room?.id === room.id && room.revision < state.room.revision) return state;
      const roundChanged = state.room?.match?.current_round?.round_id !== room?.match?.current_round?.round_id;
      const roundResult = room?.match?.current_round?.result ?? (roundChanged ? null : state.lastRoundResult);
      return { room, lastRoundResult: roundResult,
        ...(roundChanged ? { pendingGuess: null, hasSubmittedGuess: false } : {}) };
    }),
  setWsState: (wsState) => set({ wsState }),
  setPendingGuess: (pendingGuess) => set({ pendingGuess }),
  setHasSubmittedGuess: (hasSubmittedGuess) => set({ hasSubmittedGuess }),
  setRoundResult: (lastRoundResult) => set({ lastRoundResult }),
  setMatchFinished: (matchStandings, winnerPlayerId) =>
    set({ matchStandings, winnerPlayerId }),
  setErrorBanner: (errorBanner) => set({ errorBanner }),
  resetMatchUi: () =>
    set({
      pendingGuess: null,
      hasSubmittedGuess: false,
      lastRoundResult: null,
      matchStandings: null,
      winnerPlayerId: null,
      errorBanner: null,
    }),
}));
