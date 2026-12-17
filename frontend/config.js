const isLocalHost =
  window.location.protocol === "file:" ||
  ["localhost", "127.0.0.1"].includes(window.location.hostname);

window.API_BASE_URL = isLocalHost
  ? "http://localhost:5000"
  : "https://YOUR-RENDER-SERVICE.onrender.com";

window.getPhotoUrl = (photo) => {
  if (/^https?:\/\//i.test(photo)) return photo;
  return `${window.API_BASE_URL}/${String(photo).replace(/^\/+/, "")}`;
};
