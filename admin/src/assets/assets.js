import logo from './logo.png'
import add_icon from './add_icon.png'
import order_icon from './order_icon.png'
import profile_image from './profile_image.png'
import upload_area from './upload_area.png'
import parcel_icon from './parcel_icon.png'

export const assets ={
    logo,
    add_icon,
    order_icon,
    profile_image,
    upload_area,
    parcel_icon
}

export const url = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Widths photos are loaded at. The originals are about 2.4 MB each, so each place asks for a copy that fits it.
// Same sizes as the store (frontend/src/context/StoreContext.jsx), so both use the same copies.
export const PHOTO_SIZE = {
  small: 240, // thumbnails, stickers, option photos
  medium: 600, // the payment screenshot's preview
  card: 800 // item cards, the photo in the item window
};

// With a size (see PHOTO_SIZE), Cloudinary sends a lighter copy; without one, the original.
export const getImageUrl = (image, baseUrl = url, size) => {
  if (!image) return "";
  if (typeof image === "string" && (image.startsWith("http://") || image.startsWith("https://"))) {
    // SVG drawings are already light and sharp at any size
    if (size && image.startsWith("https://res.cloudinary.com/") && !/\.svg$/i.test(image)) {
      return image.replace(/\/image\/upload\/(?=v\d+\/)/, `/image/upload/f_auto,q_auto,c_limit,w_${size}/`);
    }
    return image;
  }
  return `${baseUrl}/images/${image}`;
};

