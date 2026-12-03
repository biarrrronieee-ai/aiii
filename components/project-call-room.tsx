"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Headphones, Loader2, Mic, MicOff, Phone, PhoneOff, ShieldCheck, Video } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";

type CallStatus = "idle" | "starting" | "waiting" | "connecting" | "connected" | "error";
type PresencePayload = { userId: string; sessionId: string; displayName: string; joinedAt: number };
type SignalKind = "offer" | "answer" | "ice";
type CallSignal = {
  kind: SignalKind;
  fromUserId: string;
  toUserId: string;
  fromSessionId: string;
  toSessionId: string;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseSignal(value: unknown): CallSignal | null {
  if (!isRecord(value)
    || typeof value.fromUserId !== "string"
    || typeof value.toUserId !== "string"
    || typeof value.fromSessionId !== "string"
    || typeof value.toSessionId !== "string") return null;

  const envelope = {
    fromUserId: value.fromUserId,
    toUserId: value.toUserId,
    fromSessionId: value.fromSessionId,
    toSessionId: value.toSessionId,
  };
  if ((value.kind === "offer" || value.kind === "answer") && isRecord(value.description)) {
    const expectedType = value.kind;
    if (value.description.type !== expectedType
      || (value.description.sdp !== undefined && typeof value.description.sdp !== "string")) return null;
    return {
      ...envelope,
      kind: expectedType,
      description: { type: expectedType, sdp: typeof value.description.sdp === "string" ? value.description.sdp : undefined },
    };
  }
  if (value.kind === "ice" && isRecord(value.candidate) && typeof value.candidate.candidate === "string") {
    const candidate: RTCIceCandidateInit = { candidate: value.candidate.candidate };
    if (typeof value.candidate.sdpMid === "string" || value.candidate.sdpMid === null) candidate.sdpMid = value.candidate.sdpMid;
    if (typeof value.candidate.sdpMLineIndex === "number" || value.candidate.sdpMLineIndex === null) candidate.sdpMLineIndex = value.candidate.sdpMLineIndex;
    if (typeof value.candidate.usernameFragment === "string") candidate.usernameFragment = value.candidate.usernameFragment;
    return { ...envelope, kind: "ice", candidate };
  }
  return null;
}

function presenceParticipants(channel: RealtimeChannel): PresencePayload[] {
  return Object.values(channel.presenceState<PresencePayload>()).flat()
    .filter((entry) => typeof entry.userId === "string"
      && typeof entry.sessionId === "string"
      && typeof entry.displayName === "string"
      && typeof entry.joinedAt === "number");
}

export function ProjectCallRoom({
  projectId,
  userId,
  displayName,
}: {
  projectId: string;
  userId: string;
  displayName: string;
}) {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteName, setRemoteName] = useState("");
  const [remoteHasVideo, setRemoteHasVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [error, setError] = useState("");
  const isMountedRef = useRef(true);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const sessionIdRef = useRef("");
  const peerSessionIdRef = useRef("");
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const peerReadyRef = useRef<Promise<void> | null>(null);
  const videoSenderRef = useRef<RTCRtpSender | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingSignalsRef = useRef<Array<{ payload: unknown; sessionId: string }>>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  useEffect(() => {
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  function closePeerConnection() {
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    peerReadyRef.current = null;
    videoSenderRef.current = null;
    peerSessionIdRef.current = "";
    pendingCandidatesRef.current = [];
    remoteStreamRef.current = null;
    setRemoteStream(null);
    setRemoteName("");
    setRemoteHasVideo(false);
  }

  function releaseCall(nextStatus: CallStatus, message = "") {
    const channel = channelRef.current;
    channelRef.current = null;
    if (channel) {
      void channel.unsubscribe().catch((removeError: unknown) => {
        console.error("Unable to close the creator call channel.", removeError);
      });
    }
    closePeerConnection();
    pendingSignalsRef.current = [];
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setCameraEnabled(false);
    setMuted(false);
    setError(message);
    setStatus(nextStatus);
  }

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const channel = channelRef.current;
      channelRef.current = null;
      if (channel) {
        void channel.unsubscribe().catch((removeError: unknown) => {
          console.error("Unable to close the creator call channel.", removeError);
        });
      }
      peerConnectionRef.current?.close();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function sendSignal(signal: Omit<CallSignal, "fromUserId" | "fromSessionId" | "toUserId" | "toSessionId">, peer: PresencePayload) {
    const channel = channelRef.current;
    if (!channel) throw new Error("The call channel is no longer connected.");
    const result = await channel.send({
      type: "broadcast",
      event: "signal",
      payload: {
        ...signal,
        fromUserId: userId,
        fromSessionId: sessionIdRef.current,
        toUserId: peer.userId,
        toSessionId: peer.sessionId,
      },
    });
    if (result !== "ok") throw new Error("Unable to send call connection data.");
  }

  async function createPeerConnection(peer: PresencePayload) {
    const existingConnection = peerConnectionRef.current;
    if (existingConnection && peerSessionIdRef.current === peer.sessionId) {
      await peerReadyRef.current;
      return existingConnection;
    }
    const stream = localStreamRef.current;
    if (!stream) throw new Error("Microphone access is not available.");
    closePeerConnection();
    peerSessionIdRef.current = peer.sessionId;
    const connection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    peerConnectionRef.current = connection;
    connection.onicecandidate = (event) => {
      if (!event.candidate || !isMountedRef.current || peerSessionIdRef.current !== peer.sessionId) return;
      void sendSignal({ kind: "ice", candidate: event.candidate.toJSON() }, peer)
        .catch((signalError: unknown) => setError(signalError instanceof Error ? signalError.message : "Call connection interrupted."));
    };
    connection.ontrack = (event) => {
      if (!isMountedRef.current) return;
      const stream = remoteStreamRef.current ?? new MediaStream();
      if (!stream.getTracks().some((track) => track.id === event.track.id)) stream.addTrack(event.track);
      remoteStreamRef.current = stream;
      setRemoteStream(new MediaStream(stream.getTracks()));
      const updateVideoState = () => setRemoteHasVideo(stream.getVideoTracks().some((track) => track.readyState === "live" && !track.muted));
      event.track.onmute = updateVideoState;
      event.track.onunmute = updateVideoState;
      updateVideoState();
    };
    connection.onconnectionstatechange = () => {
      if (!isMountedRef.current) return;
      if (connection.connectionState === "connected") {
        setStatus("connected");
        setError("");
      } else if (connection.connectionState === "failed") {
        releaseCall("error", "The call could not connect. Check your network and try again.");
      }
    };
    const ready = (async () => {
      for (const track of stream.getAudioTracks()) connection.addTrack(track, stream);
      const videoTransceiver = connection.addTransceiver("video", { direction: "sendrecv" });
      videoSenderRef.current = videoTransceiver.sender;
      const cameraTrack = stream.getVideoTracks()[0];
      if (cameraTrack) await videoTransceiver.sender.replaceTrack(cameraTrack);
    })();
    peerReadyRef.current = ready;
    await ready;
    return connection;
  }

  async function flushCandidates(connection: RTCPeerConnection) {
    const candidates = pendingCandidatesRef.current.splice(0);
    for (const candidate of candidates) await connection.addIceCandidate(candidate);
  }

  async function handleSignal(payload: unknown, sessionId: string) {
    if (sessionIdRef.current !== sessionId) return;
    const signal = parseSignal(payload);
    if (!signal || signal.toUserId !== userId || signal.toSessionId !== sessionId
      || signal.fromUserId === userId) return;
    const channel = channelRef.current;
    const peer = channel && presenceParticipants(channel).find((participant) =>
      participant.userId === signal.fromUserId && participant.sessionId === signal.fromSessionId);
    if (!peer) {
      if (pendingSignalsRef.current.length < 20) pendingSignalsRef.current.push({ payload, sessionId });
      return;
    }
    if (peerSessionIdRef.current && peerSessionIdRef.current !== peer.sessionId) return;
    peerSessionIdRef.current = peer.sessionId;
    setRemoteName(peer.displayName || "Collaborator");
    const connection = await createPeerConnection(peer);
    if (signal.kind === "ice" && signal.candidate) {
      if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
      else pendingCandidatesRef.current.push(signal.candidate);
      return;
    }
    if (!signal.description) return;
    await connection.setRemoteDescription(signal.description);
    await flushCandidates(connection);
    if (signal.kind === "offer") {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      await sendSignal({ kind: "answer", description: connection.localDescription ?? undefined }, peer);
      setStatus("connecting");
    }
  }

  async function syncParticipants(channel: RealtimeChannel, sessionId: string) {
    const entries = presenceParticipants(channel);
    const participantByUser = new Map<string, PresencePayload>();
    for (const entry of entries) {
      const existing = participantByUser.get(entry.userId);
      if (!existing || entry.sessionId === sessionId || entry.joinedAt < existing.joinedAt) {
        participantByUser.set(entry.userId, entry);
      }
    }
    const participants = [...participantByUser.values()].sort((a, b) => a.joinedAt - b.joinedAt || a.sessionId.localeCompare(b.sessionId));
    const myPosition = participants.findIndex((participant) => participant.sessionId === sessionId);
    if (myPosition === -1) return;
    if (participants.length > 2 && myPosition > 1) {
      releaseCall("error", "This studio room is full. Try again when another creator has left.");
      return;
    }
    const roomMembers = participants.length > 2 ? participants.slice(0, 2) : participants;
    const peer = roomMembers.find((participant) => participant.userId !== userId);
    if (!peer) {
      closePeerConnection();
      setStatus("waiting");
      return;
    }
    peerSessionIdRef.current = peer.sessionId;
    setRemoteName(peer.displayName || "Collaborator");
    setStatus((current) => current === "connected" ? current : "connecting");
    const pendingSignals = pendingSignalsRef.current.splice(0);
    for (const pending of pendingSignals) {
      void handleSignal(pending.payload, pending.sessionId).catch((signalError: unknown) => {
        setStatus("error");
        setError(signalError instanceof Error ? signalError.message : "Unable to connect the call.");
      });
    }
    if (userId.localeCompare(peer.userId) < 0 && !peerConnectionRef.current) {
      const connection = await createPeerConnection(peer);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      await sendSignal({ kind: "offer", description: connection.localDescription ?? undefined }, peer);
    }
  }

  async function startCall(withCamera: boolean) {
    setStatus("starting");
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Voice and video require a secure HTTPS connection and a supported browser.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: withCamera });
      if (!isMountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;
      sessionIdRef.current = crypto.randomUUID();
      setLocalStream(stream);
      setCameraEnabled(withCamera);
      setMuted(false);
      const channel = createClient().channel(`project-call:${projectId}`, {
        config: {
          private: true,
          presence: { key: sessionIdRef.current },
          broadcast: { ack: true },
        },
      });
      channelRef.current = channel;
      const sessionId = sessionIdRef.current;
      channel
        .on("presence", { event: "sync" }, () => {
          if (channelRef.current !== channel || sessionIdRef.current !== sessionId) return;
          void syncParticipants(channel, sessionId).catch((syncError: unknown) => {
            releaseCall("error", syncError instanceof Error ? syncError.message : "Unable to join the studio call.");
          });
        })
        .on("broadcast", { event: "signal" }, ({ payload }) => {
          if (channelRef.current !== channel || sessionIdRef.current !== sessionId) return;
          void handleSignal(payload, sessionId).catch((signalError: unknown) => {
            releaseCall("error", signalError instanceof Error ? signalError.message : "Unable to connect the call.");
          });
        })
        .subscribe((subscriptionStatus, subscriptionError) => {
          if (channelRef.current !== channel || sessionIdRef.current !== sessionId) return;
          if (subscriptionStatus === "SUBSCRIBED") {
            void channel.track({
              userId,
              sessionId,
              displayName: displayName || "Creator",
              joinedAt: Date.now(),
            }).then((result) => {
              if (result !== "ok") releaseCall("error", "Unable to announce your call to project collaborators.");
            }).catch((trackError: unknown) => {
              releaseCall("error", trackError instanceof Error ? trackError.message : "Unable to join the studio call.");
            });
          } else if (subscriptionStatus === "CHANNEL_ERROR" || subscriptionStatus === "TIMED_OUT") {
            releaseCall("error", subscriptionError?.message || "Unable to join the private call room. Check Realtime permissions.");
          }
        });
    } catch (startError) {
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      if (!isMountedRef.current) return;
      setLocalStream(null);
      setStatus("error");
      setError(startError instanceof Error ? startError.message : "Unable to start the call.");
    }
  }

  function toggleMicrophone() {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }

  async function toggleCamera() {
    if (cameraBusy) return;
    setCameraBusy(true);
    setError("");
    try {
      const stream = localStreamRef.current;
      if (!stream) return;
      const currentTrack = stream.getVideoTracks()[0];
      if (currentTrack) {
        if (currentTrack.enabled) {
          await videoSenderRef.current?.replaceTrack(null);
          stream.removeTrack(currentTrack);
          currentTrack.stop();
          setCameraEnabled(false);
        } else {
          currentTrack.enabled = true;
          await videoSenderRef.current?.replaceTrack(currentTrack);
          setCameraEnabled(true);
        }
        setLocalStream(new MediaStream(stream.getTracks()));
      } else {
        const cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const track = cameraStream.getVideoTracks()[0];
        if (!track) throw new Error("No camera was found.");
        if (!isMountedRef.current || localStreamRef.current !== stream) {
          cameraStream.getTracks().forEach((cameraTrack) => cameraTrack.stop());
          return;
        }
        stream.addTrack(track);
        await videoSenderRef.current?.replaceTrack(track);
        setLocalStream(new MediaStream(stream.getTracks()));
        setCameraEnabled(true);
      }
    } catch (cameraError) {
      if (isMountedRef.current) setError(cameraError instanceof Error ? cameraError.message : "Unable to update camera access.");
    } finally {
      if (isMountedRef.current) setCameraBusy(false);
    }
  }

  const active = status === "starting" || status === "waiting" || status === "connecting" || status === "connected";
  const statusLabel = status === "starting" ? "Preparing your call"
    : status === "waiting" ? "Waiting for your collaborator"
      : status === "connecting" ? "Connecting securely"
        : status === "connected" ? "Connected"
          : status === "error" ? "Call needs attention" : "Ready when you are";

  return (
    <section className={`project-call-card${active ? " project-call-active" : ""}`} aria-labelledby="project-call-title">
      <header className="project-call-header">
        <span className="project-call-icon"><Video size={17} /></span>
        <div className="project-call-title">
          <span className="eyebrow">CREATE TOGETHER</span>
          <h2 id="project-call-title">Studio voice &amp; video</h2>
        </div>
        <span className={`project-call-status ${status === "connected" ? "is-connected" : ""}`}><i />{statusLabel}</span>
      </header>
      {active ? (
        <div className="project-call-stage">
          <div className="project-call-remote">
            {remoteStream && remoteHasVideo
              ? <video ref={(element) => { if (element && remoteStream) element.srcObject = remoteStream; }} autoPlay playsInline aria-label={`${remoteName || "Collaborator"} on camera`} />
              : <div className="project-call-avatar"><span>{remoteName ? remoteName.slice(0, 1).toUpperCase() : <Headphones size={24} />}</span><strong>{remoteName || "Waiting for collaborator"}</strong><small>{remoteStream ? "Voice connected" : "Invite your collaborator to join this room"}</small></div>}
            <span className="project-call-name">{remoteName || "Project room"}</span>
          </div>
          <div className="project-call-local">
            {localStream && cameraEnabled
              ? <video ref={localVideoRef} autoPlay playsInline muted aria-label="Your camera preview" />
              : <div className="project-call-local-placeholder"><CameraOff size={17} /><span>Your camera is off</span></div>}
            <span className="project-call-name">You{muted ? " · Muted" : ""}</span>
          </div>
          <audio ref={remoteAudioRef} autoPlay aria-label="Collaborator audio" className="visually-hidden" />
        </div>
      ) : (
        <div className="project-call-intro">
          <div>
            <strong>Work through a page together.</strong>
            <p>Start a private call with one project collaborator. Your camera stays off unless you choose video.</p>
          </div>
          <div className="project-call-actions">
            <button type="button" className="button button-quiet" onClick={() => void startCall(false)} disabled={status === "starting"}>
              {status === "starting" ? <Loader2 className="spin" size={15} /> : <Headphones size={15} />} Join with voice
            </button>
            <button type="button" className="button button-dark" onClick={() => void startCall(true)} disabled={status === "starting"}>
              <Video size={15} /> Join with camera
            </button>
          </div>
        </div>
      )}
      {active && <div className="project-call-controls">
        <button type="button" className={`call-control${muted ? " is-off" : ""}`} onClick={toggleMicrophone} aria-label={muted ? "Turn microphone on" : "Mute microphone"} title={muted ? "Turn microphone on" : "Mute microphone"}>
          {muted ? <MicOff size={16} /> : <Mic size={16} />}<span>{muted ? "Unmute" : "Mute"}</span>
        </button>
        <button type="button" className={`call-control${!cameraEnabled ? " is-off" : ""}`} onClick={() => void toggleCamera()} disabled={cameraBusy} aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"} title={cameraEnabled ? "Turn camera off" : "Turn camera on"}>
          {cameraBusy ? <Loader2 className="spin" size={16} /> : cameraEnabled ? <Camera size={16} /> : <CameraOff size={16} />}<span>{cameraEnabled ? "Camera off" : "Camera on"}</span>
        </button>
        <button type="button" className="call-control call-hangup" onClick={() => releaseCall("idle")} aria-label="Leave call" title="Leave call"><PhoneOff size={16} /><span>Leave call</span></button>
      </div>}
      {error && <p className="project-call-error" role="alert">{error}</p>}
      <footer className="project-call-footer"><ShieldCheck size={14} /><span>Private to project members · Not recorded · Peer-to-peer (your IP may be visible)</span><Phone size={13} /></footer>
      {active && <div className="project-call-dock" aria-label="Persistent call controls">
        <span className="project-call-dock-status"><i />{remoteName ? `With ${remoteName}` : statusLabel}</span>
        <button type="button" onClick={toggleMicrophone} aria-label={muted ? "Turn microphone on" : "Mute microphone"} title={muted ? "Turn microphone on" : "Mute microphone"}>
          {muted ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
        <button type="button" onClick={() => void toggleCamera()} disabled={cameraBusy} aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"} title={cameraEnabled ? "Turn camera off" : "Turn camera on"}>
          {cameraBusy ? <Loader2 className="spin" size={16} /> : cameraEnabled ? <Camera size={16} /> : <CameraOff size={16} />}
        </button>
        <button type="button" className="project-call-dock-leave" onClick={() => releaseCall("idle")} aria-label="Leave call" title="Leave call"><PhoneOff size={16} /></button>
      </div>}
    </section>
  );
}
