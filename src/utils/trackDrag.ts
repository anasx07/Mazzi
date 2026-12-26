import type { DragEvent } from "react";
import type { TrackMetadata } from "../types/music";

export const TRACK_DRAG_MIME = "application/x-mazzi-track";

export function setTrackDragData(e: DragEvent, track: TrackMetadata): void {
  try {
    e.dataTransfer.setData(TRACK_DRAG_MIME, JSON.stringify(track));
    if (!e.dataTransfer.getData("text/plain")) {
      e.dataTransfer.setData("text/plain", `${track.title} - ${track.artist}`);
    }
  } catch {
    // ignore dataTransfer errors
  }
}

export function hasTrackDragData(e: DragEvent): boolean {
  try {
    return Array.from(e.dataTransfer.types || []).includes(TRACK_DRAG_MIME);
  } catch {
    return false;
  }
}

export function getDraggedTrack(e: DragEvent): TrackMetadata | null {
  try {
    const raw = e.dataTransfer.getData(TRACK_DRAG_MIME);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrackMetadata;
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.title !== "string") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
