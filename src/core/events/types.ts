/** Relative seconds from first capture frame (QPC-synced). */
export type RelTime = number;

export type MouseMoveEvent = {
  t: RelTime;
  k: "move";
  x: number;
  y: number;
};

export type MouseButtonEvent = {
  t: RelTime;
  k: "down" | "up";
  button: "left" | "right" | "middle";
  x: number;
  y: number;
};

/** Keyboard marker — NEVER includes character or vkCode. */
export type KeyMarkerEvent = {
  t: RelTime;
  k: "key";
};

export type CursorShapeEvent = {
  t: RelTime;
  k: "cursor";
  shape: "arrow" | "ibeam" | "hand" | "cross" | "size" | "wait";
};

export type InputEvent =
  | MouseMoveEvent
  | MouseButtonEvent
  | KeyMarkerEvent
  | CursorShapeEvent;

export type EventLog = {
  version: 1;
  /** QPC ticks of first video frame; events.t already relative to this. */
  startedAtQpc: number;
  events: InputEvent[];
};

export function assertNoKeyContent(events: InputEvent[]): void {
  for (const e of events) {
    const keys = Object.keys(e);
    if (keys.includes("vk") || keys.includes("char") || keys.includes("vkCode")) {
      throw new Error("privacy: forbidden key content field present");
    }
    if (e.k === "key" && keys.some((key) => key !== "t" && key !== "k")) {
      throw new Error("privacy: KeyMarker must only have t and k");
    }
  }
}
