import React, { useState } from "react";
import { toast } from "react-toastify";
import { prepareImage, postUploadWithRetry, uploadErrorMessage } from "../../utils/imageUpload";
import { getImageUrl, PHOTO_SIZE } from "../../assets/assets";

/**
 * Photo of one gift in a package (mug, mirror), uploaded by the admin and shown to customers.
 * Props: title, value (stored image), onChange(image), url
 */
const GiftPhotoEditor = ({ title, value, onChange, url, required = true }) => {
  const [uploading, setUploading] = useState(false);
  const inputId = `gift-photo-${title.replace(/\W/g, "")}`;

  const handleFile = async (picked) => {
    if (!picked) return;
    setUploading(true);
    try {
      // Read fully and shrink big phone photos so the upload works on the first try
      const file = await prepareImage(picked);
      if (file.size > 10 * 1024 * 1024) {
        toast.error("File size exceeds 10MB limit. Please choose a smaller photo.");
        return;
      }
      const res = await postUploadWithRetry(`${url}/api/food/option-image`, () => {
        const formData = new FormData();
        formData.append("image", file);
        return formData;
      });
      if (res.data.success) {
        onChange(res.data.image);
      } else {
        toast.error(res.data.message || "Photo upload failed");
      }
    } catch (err) {
      toast.error(uploadErrorMessage(err, "Photo upload failed"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="form-group option-editor gift-photo-editor">
      <label className="form-label">
        {title} {required ? <span className="label-req">*</span> : <span className="label-opt">(optional)</span>}
      </label>
      <p className="label-subtext">Shown to customers for this gift when they customise the package.</p>
      <div className="gift-photo-row">
        <label htmlFor={inputId} className="option-photo gift-photo-box" title="Upload photo">
          {uploading ? (
            <span className="option-photo-empty">…</span>
          ) : value ? (
            <img src={getImageUrl(value, url, PHOTO_SIZE.small)} alt={title} />
          ) : (
            <span className="option-photo-empty">📷</span>
          )}
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            handleFile(e.target.files[0]);
            e.target.value = "";
          }}
        />
        <label htmlFor={inputId} className="btn-text-action gift-photo-action">
          {value ? "Replace photo" : "Upload photo"}
        </label>
      </div>
    </div>
  );
};

export default GiftPhotoEditor;
