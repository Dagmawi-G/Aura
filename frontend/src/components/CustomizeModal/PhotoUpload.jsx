import React, { useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { getImageUrl } from "../../context/StoreContext";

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

  const handleFile = async (file) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      toast.error("Please choose a JPG, PNG or WEBP photo.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("That photo is larger than 5MB. Please choose a smaller one.");
      return;
    }
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await axios.post(`${url}${endpoint}`, formData);
      if (res.data.success) {
        onChange(res.data.image);
        toast.success("Photo uploaded!");
      } else {
        toast.error(res.data.message || "Photo upload failed. Please try again.");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Photo upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-upload-box">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          handleFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      {value ? (
        <div className="photo-upload-preview">
          <img src={getImageUrl(value, url)} alt="Your photo" />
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
