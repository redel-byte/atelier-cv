"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

type ZoomAnchor = {
  clientX: number;
  clientY: number;
  x: number;
  y: number;
};

export function useCanvasNavigation(
  surfaceRef: RefObject<HTMLDivElement | null>,
  stageRef: RefObject<HTMLDivElement | null>,
  zoom: number,
  setZoom: (zoom: number) => void,
  enabled: boolean,
) {
  const renderedZoom = useRef(zoom);
  const requestedZoom = useRef(zoom);
  const anchor = useRef<ZoomAnchor | null>(null);

  useLayoutEffect(() => {
    renderedZoom.current = zoom;
    requestedZoom.current = zoom;
    const point = anchor.current;
    anchor.current = null;
    const surface = surfaceRef.current;
    const stage = stageRef.current;
    if (!point || !surface || !stage) return;

    // Read the new position: centering changes as the page grows or shrinks.
    const rect = stage.getBoundingClientRect();
    surface.scrollLeft += rect.left + point.x * zoom - point.clientX;
    surface.scrollTop += rect.top + point.y * zoom - point.clientY;
  }, [zoom, surfaceRef, stageRef]);

  useEffect(() => {
    const viewport = surfaceRef.current;
    if (!enabled || !viewport) return;
    const surface = viewport;

    let pan: {
      pointerId: number;
      x: number;
      y: number;
      scrollLeft: number;
      scrollTop: number;
    } | null = null;

    function wheel(event: WheelEvent) {
      const stage = stageRef.current;
      // Leave horizontal trackpad gestures available for panning.
      if (
        !stage ||
        !event.deltaY ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
      )
        return;
      event.preventDefault();

      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? surface.clientHeight
            : 1;
      const delta = Math.max(-240, Math.min(240, event.deltaY * unit));
      // Fit page can be below 30% on short windows. Scrolling down must never
      // enlarge that fitted page just to reach the usual minimum.
      const minimum = Math.min(0.3, requestedZoom.current);
      const next = Math.max(
        minimum,
        Math.min(1.5, requestedZoom.current * Math.exp(-delta * 0.002)),
      );
      if (next === requestedZoom.current) return;

      const rect = stage.getBoundingClientRect();
      anchor.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        x: (event.clientX - rect.left) / renderedZoom.current,
        y: (event.clientY - rect.top) / renderedZoom.current,
      };
      requestedZoom.current = next;
      setZoom(next);
    }

    function stopPan() {
      const pointerId = pan?.pointerId;
      pan = null;
      surface.classList.remove("is-panning");
      if (pointerId !== undefined && surface.hasPointerCapture(pointerId))
        surface.releasePointerCapture(pointerId);
    }

    function pointerDown(event: PointerEvent) {
      if (event.button !== 1) return;
      // Suppress the browser's middle-button autoscroll without taking over
      // left-button text selection, editing, or section dragging.
      event.preventDefault();
      pan = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        scrollLeft: surface.scrollLeft,
        scrollTop: surface.scrollTop,
      };
      surface.setPointerCapture(event.pointerId);
      surface.classList.add("is-panning");
    }

    function pointerMove(event: PointerEvent) {
      if (!pan || pan.pointerId !== event.pointerId) return;
      if (!(event.buttons & 4)) {
        stopPan();
        return;
      }
      event.preventDefault();
      surface.scrollLeft = pan.scrollLeft + pan.x - event.clientX;
      surface.scrollTop = pan.scrollTop + pan.y - event.clientY;
    }

    function auxiliaryClick(event: MouseEvent) {
      if (event.button === 1) event.preventDefault();
    }

    surface.addEventListener("wheel", wheel, { passive: false });
    surface.addEventListener("pointerdown", pointerDown);
    surface.addEventListener("auxclick", auxiliaryClick);
    surface.addEventListener("pointermove", pointerMove);
    surface.addEventListener("pointerup", stopPan);
    surface.addEventListener("pointercancel", stopPan);
    surface.addEventListener("lostpointercapture", stopPan);
    return () => {
      stopPan();
      anchor.current = null;
      surface.removeEventListener("wheel", wheel);
      surface.removeEventListener("pointerdown", pointerDown);
      surface.removeEventListener("auxclick", auxiliaryClick);
      surface.removeEventListener("pointermove", pointerMove);
      surface.removeEventListener("pointerup", stopPan);
      surface.removeEventListener("pointercancel", stopPan);
      surface.removeEventListener("lostpointercapture", stopPan);
    };
  }, [enabled, surfaceRef, stageRef, setZoom]);
}
