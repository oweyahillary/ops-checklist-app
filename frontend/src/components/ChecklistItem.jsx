/**
 * components/ChecklistItem.jsx
 *
 * Props:
 *   item ({id, label, expectedAnswer}) — the checklist item to render.
 *        expectedAnswer is the compliant answer (defaults to true = "Yes").
 *   value ({answer: boolean|null, comment: string, photos: [{id, url}]})
 *   onChange (fn(itemId, value)) — called on any change
 * Purpose: One row of the checklist. When the NON-compliant (flagged) answer
 *          is selected — usually "No", but "Yes" for negatively phrased items —
 *          the row turns red and reveals a required comment plus optional photo
 *          evidence. Photos are uploaded immediately (downscaled first) and the
 *          returned attachment ids ride along in `value.photos`.
 */

import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { uploadPhoto } from '../api/attachments';
import { downscaleImage } from '../utils/image';
import CameraCapture from './CameraCapture';

export default function ChecklistItem({ item, value, onChange }) {
  const { token } = useAuth();
  const { answer, comment, photos = [] } = value;
  const expected = item.expectedAnswer !== false; // default: "Yes" is good
  const answered = answer !== null;
  const isFlagged = answered && answer !== expected;
  const requiresEvidence = item.requiresEvidence === true;
  // A comment is asked for on a flagged answer or an evidence-required item.
  const showComment = isFlagged || requiresEvidence;
  // The camera is offered on ANY answered item (and always for evidence items),
  // so staff can attach a photo to a Yes or a No.
  const showPhoto = answered || requiresEvidence;

  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState(null);

  function setAnswer(next) {
    // Photos are kept across answer changes; the comment is cleared only when
    // it no longer applies (not flagged and not evidence-required).
    const keepComment = next !== expected || requiresEvidence;
    onChange(item.id, keepComment ? { answer: next } : { answer: next, comment: '' });
  }

  function setComment(next) {
    onChange(item.id, { comment: next });
  }

  async function handleCapture(file) {
    setCameraOpen(false);
    setPhotoError(null);
    setUploading(true);
    try {
      const small = await downscaleImage(file);
      const { id } = await uploadPhoto(small, token);
      onChange(item.id, { photos: [...photos, { id, url: URL.createObjectURL(small) }] });
    } catch (err) {
      setPhotoError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(id) {
    onChange(item.id, { photos: photos.filter((p) => p.id !== id) });
  }

  return (
    <div
      className={`checklist-row ${isFlagged ? 'checklist-row--flagged' : ''} ${
        requiresEvidence && !isFlagged ? 'checklist-row--evidence' : ''
      }`}
    >
      <p className="checklist-label">
        {item.label}
        {requiresEvidence && <span className="evidence-tag">Evidence required</span>}
      </p>
      {!expected && (
        <p className="checklist-hint">Compliant answer is “No” — a “Yes” flags this item.</p>
      )}
      {requiresEvidence && !isFlagged && (
        <p className="checklist-hint checklist-hint--evidence">Photo and comment required for this item.</p>
      )}

      <div className="checklist-toggle">
        <button
          type="button"
          className={`toggle-btn toggle-btn--yes ${answer === true ? 'active' : ''}`}
          onClick={() => setAnswer(true)}
        >
          Yes
        </button>
        <button
          type="button"
          className={`toggle-btn toggle-btn--no ${answer === false ? 'active' : ''}`}
          onClick={() => setAnswer(false)}
        >
          No
        </button>
      </div>

      {(showComment || showPhoto) && (
        <>
          {showComment && (
            <textarea
              className="checklist-comment"
              placeholder={isFlagged ? "What's wrong? (required)" : 'Add a comment (required)'}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          )}

          <div className="checklist-photos">
            {photos.map((p) => (
              <div key={p.id} className="checklist-thumb">
                <img src={p.url} alt="Attached evidence" />
                <button
                  type="button"
                  className="checklist-thumb-remove"
                  aria-label="Remove photo"
                  onClick={() => removePhoto(p.id)}
                >
                  ×
                </button>
              </div>
            ))}

            <button
              type="button"
              className={`add-photo ${uploading ? 'add-photo--busy' : ''}`}
              onClick={() => setCameraOpen(true)}
              disabled={uploading}
            >
              <span>{uploading ? '…' : '📷'}</span>
              {uploading ? 'Adding' : 'Camera'}
            </button>
          </div>
          {photoError && <p className="checklist-hint">{photoError}</p>}
        </>
      )}

      {cameraOpen && (
        <CameraCapture onCapture={handleCapture} onClose={() => setCameraOpen(false)} />
      )}
    </div>
  );
}
