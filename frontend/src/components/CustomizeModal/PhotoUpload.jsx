import React, { useRef, useState } from "react";
import { toast } from "react-toastify";
import { getImageUrl, PHOTO_SIZE } from "../../context/StoreContext";
import { prepareImage, postUploadWithRetry, uploadErrorMessage } from "../../utils/imageUpload";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

/**
 * Lets the customer upload the photo to print on their gift.
 * The photo is stored on the server right away; only its reference goes into the cart.
 * Props: value (stored image), onChange(image), url, required, onUploadingChange(bool),
 *        endpoint (upload route), emptyText (text on the empty box)
 */
const PhotoUpload = ({
  value,
  onChange,
  url,
  required = false,
  onUploadingChange,
  endpoint = "/api/order/upload-design",
  emptyText = "Tap to upload a photo"
}) => {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const setBusy = (busy) => {
    setUploading(busy);
    if (onUploadingChange) onUploadingChange(busy);
  };

  const handleFile = async (picked) => {
    if (!picked) return;
    if (picked.type && !picked.type.startsWith("image/") && picked.type !== "application/octet-stream") {
      toast.error("Please choose a photo (JPG, PNG or WEBP).");
      return;
    }
    setBusy(true);
    try {
      // Read the photo fully and shrink big phone photos, so the upload works on the first try
      const file = await prepareImage(picked);
      if (!ACCEPTED.includes(file.type) && !/image\/hei[cf]/.test(file.type)) {
        toast.error("Please choose a JPG, PNG or WEBP photo.");
        return;
      }
      if (file.size > MAX_BYTES) {
        toast.error("That photo is larger than 5MB. Please choose a smaller one.");
        return;
      }
      const res = await postUploadWithRetry(`${url}${endpoint}`, () => {
        const formData = new FormData();
        formData.append("image", file);
        return formData;
      });
      if (res.data.success) {
        onChange(res.data.image);
        toast.success("Photo uploaded!");
      } else {
        toast.error(res.data.message || "Photo upload failed. Please try again.");
      }
    } catch (err) {
      toast.error(uploadErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-upload-box">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          handleFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      {value ? (
        <div className="photo-upload-preview">
          <img src={getImageUrl(value, url, PHOTO_SIZE.medium)} alt="Your photo" />
          <div className="photo-upload-actions">
            <button type="button" className="photo-btn" onClick={() => inputRef.current?.click()} disabled={uploading}>
              {uploading ? "Uploading…" : "Replace photo"}
            </button>
            {!required && (
              <button type="button" className="photo-btn subtle" onClick={() => onChange("")} disabled={uploading}>
                Remove
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="photo-upload-drop"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          <span className="photo-upload-icon">{uploading ? "⏳" : "📷"}</span>
          <span className="photo-upload-text">{uploading ? "Uploading your photo…" : emptyText}</span>
          <span className="photo-upload-sub">JPG, PNG or WEBP, up to 5MB</span>
        </button>
      )}
    </div>
  );
};

export default PhotoUpload;
