import React, { useCallback, useEffect, useRef, useState } from "react";
import "./StickerScroll.css";

const MIN_THUMB = 32;

// A scrolling list with a scroll bar that never hides, so customers see there are more stickers.
// Phones hide the browser's own bar when nobody is scrolling, and it can't be forced to stay, so this one is drawn here.
const StickerScroll = ({ className = "", children }) => {
  const boxRef = useRef(null);
  const contentRef = useRef(null);
  const trackRef = useRef(null);
  const drag = useRef(null);
  const [thumb, setThumb] = useState(null); // { height, top } in px, or null when everything already fits

  const measure = useCallback(() => {
    const box = boxRef.current;
    const track = trackRef.current;
    if (!box || !track) return;
    const hidden = box.scrollHeight - box.clientHeight;
    if (hidden <= 1) {
      setThumb(null);
      return;
    }
    const space = track.clientHeight;
    const height = Math.max(MIN_THUMB, (box.clientHeight / box.scrollHeight) * space);
    const progress = Math.min(1, Math.max(0, box.scrollTop / hidden));
    setThumb({ height, top: progress * (space - height) });
  }, []);

  // The list changes size when the tab changes or its pictures load
  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(boxRef.current);
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [measure]);

  // The bar can be dragged, and pressing anywhere on it jumps there
  const scrollToPointer = (e) => {
    const track = trackRef.current;
    const box = boxRef.current;
    const y = e.clientY - track.getBoundingClientRect().top - drag.current;
    const space = track.clientHeight - thumb.height;
    box.scrollTop = (y / space) * (box.scrollHeight - box.clientHeight);
  };

  const startDrag = (e) => {
    if (!thumb) return;
    const y = e.clientY - trackRef.current.getBoundingClientRect().top;
    const onThumb = y >= thumb.top && y <= thumb.top + thumb.height;
    drag.current = onThumb ? y - thumb.top : thumb.height / 2;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrollToPointer(e);
  };

  const moveDrag = (e) => {
    if (drag.current !== null) scrollToPointer(e);
  };

  const endDrag = () => {
    drag.current = null;
  };

  return (
    <div className="sticker-scroll">
      <div className={`sticker-scroll-box ${className}`} ref={boxRef} onScroll={measure}>
        <div ref={contentRef}>{children}</div>
      </div>
      <div
        className={`sticker-scroll-bar ${thumb ? "" : "not-needed"}`}
        aria-hidden="true"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="sticker-scroll-track" ref={trackRef}>
          {thumb && <div className="sticker-scroll-thumb" style={{ height: thumb.height, transform: `translateY(${thumb.top}px)` }} />}
        </div>
      </div>
    </div>
  );
};

export default StickerScroll;
