/**
 * components/CameraCapture.jsx
 *
 * Props:
 *   onCapture (fn(file: File)) — called with EACH freshly taken JPEG. The modal
 *                    stays open after a shot so several photos can be taken in a
 *                    row; the parent appends each to the item's photos.
 *   onClose   (fn()) — dismiss the camera (tap "Done" when finished).
 *
 * Purpose: A full-screen camera modal that opens the device camera directly
 * (rear camera on phones) via getUserMedia and captures frames. There is NO
 * file/gallery option by design — photo evidence for the checklist must be
 * taken on the spot, not uploaded from the camera roll.
 *
 * Reliability: on teardown the stream's tracks are stopped AND the <video>'s
 * srcObject is cleared, so the camera hardware is released cleanly and the next
 * open (a second photo, or another question) isn't a black frame. An explicit
 * play() after attaching the stream covers browsers that don't autoplay on
 * re-open. Requires a secure context (HTTPS, or localhost in dev) + permission.
 */

import { useEffect, useRef, useState } from 'react';

export default function CameraCapture({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState(0); // photos taken this session (for the Done label)

  useEffect(() => {
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('This device or browser can’t open a camera.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          // Some browsers leave the frame black on a re-open unless play() is
          // called explicitly (autoplay doesn't always re-trigger).
          try {
            await videoRef.current.play();
          } catch {
            /* autoPlay attribute will cover most cases */
          }
          setReady(true);
        }
      } catch (err) {
        setError(
          err.name === 'NotAllowedError'
            ? 'Camera permission was denied.'
            : err.name === 'NotFoundError'
            ? 'No camera found on this device.'
            : 'Could not open the camera.'
        );
      }
    }

    start();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      // Detach the stopped stream so the camera frees up and re-opens cleanly.
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        onCapture(new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }));
        setCount((c) => c + 1); // keep the camera open for the next shot
      },
      'image/jpeg',
      0.85
    );
  }

  return (
    <div className="camera-overlay" role="dialog" aria-modal="true" aria-label="Take a photo">
      <div className="camera-modal">
        {error ? (
          <div className="camera-error">
            <p>{error}</p>
            <button className="submit-btn" onClick={onClose}>Close</button>
          </div>
        ) : (
          <>
            <video ref={videoRef} className="camera-video" autoPlay playsInline muted />
            <div className="camera-controls">
              <button type="button" className="camera-cancel" onClick={onClose}>
                {count > 0 ? `Done (${count})` : 'Cancel'}
              </button>
              <button
                type="button"
                className="camera-shutter"
                onClick={capture}
                disabled={!ready}
                aria-label="Take photo"
              />
              <span className="camera-spacer" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
