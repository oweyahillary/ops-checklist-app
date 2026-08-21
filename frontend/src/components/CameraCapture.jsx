/**
 * components/CameraCapture.jsx
 *
 * Props:
 *   onCapture (fn(file: File)) — called with a freshly taken JPEG
 *   onClose   (fn()) — dismiss without capturing
 *
 * Purpose: A full-screen camera modal that opens the device camera directly
 * (rear camera on phones) via getUserMedia and captures a frame. There is NO
 * file/gallery option by design — photo evidence for the checklist must be
 * taken on the spot, not uploaded from the camera roll. Requires a secure
 * context (HTTPS, or localhost in dev) and camera permission.
 */

import { useEffect, useRef, useState } from 'react';

export default function CameraCapture({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);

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
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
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
                Cancel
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
