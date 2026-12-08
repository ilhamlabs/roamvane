import { useCallback, useEffect, useRef } from "react";
import { useRoomStore } from "@/entities/room/store";
import { useSessionStore } from "@/entities/session/store";
import { useBrowserMapsKeyStore } from "@/entities/maps-key/store";
import { ApiError, publicApi } from "@/shared/api/client";
import { RoomWebSocketClient } from "@/shared/api/wsClient";
import { clientMapsKey } from "@/shared/lib/maps/clientKey";
import type { MapsAdapterBundle } from "@/shared/lib/maps/types";
import type { LatLng, MatchStanding, RoomSnapshot, RoundResult } from "@/shared/types/game";

export function useRoomController(roomId: string | undefined, adapter: MapsAdapterBundle) {
  const sessionToken = useSessionStore((s) => s.sessionToken);
  const reconnectToken = useSessionStore((s) => s.reconnectToken);
  const playerId = useSessionStore((s) => s.playerId);
  const bootstrap = useSessionStore((s) => s.bootstrap);
  const browserKey = useBrowserMapsKeyStore((s) => s.apiKey);
  const apiKey = clientMapsKey(bootstrap, browserKey);

  const room = useRoomStore((s) => s.room);
  const setRoom = useRoomStore((s) => s.setRoom);
  const setWsState = useRoomStore((s) => s.setWsState);
  const setPendingGuess = useRoomStore((s) => s.setPendingGuess);
  const setHasSubmittedGuess = useRoomStore((s) => s.setHasSubmittedGuess);
  const setRoundResult = useRoomStore((s) => s.setRoundResult);
  const setMatchFinished = useRoomStore((s) => s.setMatchFinished);
  const setErrorBanner = useRoomStore((s) => s.setErrorBanner);

  const wsRef = useRef<RoomWebSocketClient | null>(null);
  const resolvingRoundRef = useRef<string | null>(null);

  const resolveHostRound = useCallback(
    async (targetRoom: RoomSnapshot, candidate: LatLng, roundId: string) => {
      const resolutionKey = `${targetRoom.id}:${roundId}:${candidate.lat}:${candidate.lng}`;
      if (!sessionToken || resolvingRoundRef.current === resolutionKey) return;
      resolvingRoundRef.current = resolutionKey;

      try {
        if (!bootstrap?.demo_mode) {
          if (!apiKey) throw new Error("Add your Google Maps key in Settings before playing.");
          await adapter.loader.load(apiKey);
        } else {
          await adapter.loader.load("demo");
        }

        const resolved = await adapter.resolver.resolve(candidate, 5000, targetRoom.settings.movement_mode);
        if (!resolved) {
          const retried = await publicApi.retryRoundCandidate(sessionToken, targetRoom.id);
          if (resolvingRoundRef.current === resolutionKey) resolvingRoundRef.current = null;
          setRoom(retried.room);
          return;
        }

        const updated = await publicApi.prepareRound(sessionToken, targetRoom.id, {
          round_id: roundId,
          pano_id: resolved.panoId,
          actual_lat: resolved.actualCoords.lat,
          actual_lng: resolved.actualCoords.lng,
          heading: resolved.heading,
          pitch: resolved.pitch,
        });
        setRoom(updated.room);
      } catch (err) {
        setErrorBanner(err instanceof ApiError && err.code === "ROUND_PREP_FAILED" && targetRoom.settings.movement_mode === "MOVING"
          ? "No connected Street View found for this map. Try 360° panorama or choose another location."
          : err instanceof Error ? err.message : "Failed to prepare Street View round.");
      }
    },
    [adapter, apiKey, bootstrap, sessionToken, setErrorBanner, setRoom],
  );

  // Trigger host resolution whenever room enters PREPARING_ROUND
  useEffect(() => {
    if (!bootstrap || !room || !playerId || room.host_player_id !== playerId) return;
    const cur = room.match?.current_round;
    if (
      room.match?.status === "PREPARING_ROUND" &&
      cur?.candidate_coords &&
      !cur.pano_id
    ) {
      void resolveHostRound(room, cur.candidate_coords, cur.round_id);
    }
  }, [bootstrap, playerId, resolveHostRound, room]);

  useEffect(() => {
    if (!roomId || !sessionToken) return;
    let active = true;

    publicApi
      .getRoom(sessionToken, roomId)
      .then((res) => {
        if (active) setRoom(res.room);
      })
      .catch((err) => {
        if (active) setErrorBanner(err instanceof Error ? err.message : "Unable to load room.");
      });

    const client = new RoomWebSocketClient({
      roomId,
      sessionToken,
      reconnectToken,
      onStateChange: setWsState,
      onMessage: (msg) => {
        const p = msg.payload;
        if (msg.type === "ROOM_STATE" || msg.type === "PLAYER_JOINED" || msg.type === "PLAYER_LEFT") {
          if (p.reconnect_token && typeof p.reconnect_token === "string") {
            client.updateReconnectToken(p.reconnect_token);
          }
          if (p.room) {
            const snap = p.room as RoomSnapshot;
            if (playerId && !snap.players.some((player) => player.id === playerId)) {
              setErrorBanner("You are no longer in this room.");
              setRoom(null);
              return;
            }
            setRoom(snap);
            if (snap.match?.current_round?.result) setRoundResult(snap.match.current_round.result);
            const cur = snap.match?.current_round;
            if (cur && playerId) {
              setHasSubmittedGuess(cur.submitted_player_ids.includes(playerId));
            }
          }
        } else if (msg.type === "MATCH_STARTED") {
          useRoomStore.getState().resetMatchUi();
          if (sessionToken) {
            void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
          }
        } else if (msg.type === "ROUND_PREPARING") {
          setPendingGuess(null);
          setHasSubmittedGuess(false);
          setRoundResult(null);
          if (sessionToken) {
            void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
          }
        } else if (msg.type === "ROUND_STARTED") {
          setPendingGuess(null);
          setHasSubmittedGuess(false);
          setRoundResult(null);
          if (sessionToken) {
            void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
          }
        } else if (msg.type === "GUESS_ACCEPTED") {
          setHasSubmittedGuess(true);
        } else if (msg.type === "PLAYER_SUBMITTED") {
          const pid = String(p.player_id ?? "");
          const curRoom = useRoomStore.getState().room;
          if (curRoom?.match?.current_round && pid) {
            const ids = curRoom.match.current_round.submitted_player_ids;
            if (!ids.includes(pid)) {
              setRoom({
                ...curRoom,
                match: {
                  ...curRoom.match,
                  current_round: {
                    ...curRoom.match.current_round,
                    submitted_player_ids: [...ids, pid],
                  },
                },
              });
            }
          }
        } else if (msg.type === "ROUND_RESULTS") {
          if (p.result) {
            setRoundResult(p.result as RoundResult);
          }
          if (sessionToken) {
            void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
          }
        } else if (msg.type === "MATCH_FINISHED") {
          if (Array.isArray(p.standings)) {
            setMatchFinished(
              p.standings as MatchStanding[],
              (p.winner_player_id as string | null) ?? null,
            );
          }
          if (sessionToken) {
            void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
          }
        } else if (msg.type === "ERROR") {
          setErrorBanner(String(p.message ?? "WebSocket error"));
          void publicApi.getRoom(sessionToken, roomId).then((r) => setRoom(r.room));
        }
      },
    });

    wsRef.current = client;
    client.connect();

    return () => {
      active = false;
      client.disconnect();
      wsRef.current = null;
    };
  }, [
    playerId,
    reconnectToken,
    roomId,
    sessionToken,
    setErrorBanner,
    setHasSubmittedGuess,
    setMatchFinished,
    setPendingGuess,
    setRoom,
    setRoundResult,
    setWsState,
  ]);

  const sendWs = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      wsRef.current?.send(type, payload);
    },
    [],
  );

  return { sendWs };
}
