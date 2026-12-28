import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./DeliveryMap.css";
import { getNearestAddisPlace, reverseGeocodeCoordinates, searchAddisPlaces } from "../../utils/geocoding";
import { ADDIS_CENTER, isInsideDeliveryArea } from "../../utils/deliveryArea";

const OUTSIDE_MESSAGE = "We only deliver inside Addis Ababa. Please choose a spot in the city.";
const CLOSE_ZOOM = 16;

const pinIcon = L.divIcon({
  className: "delivery-map-pin",
  html: '<svg viewBox="0 0 34 42" width="34" height="42" aria-hidden="true"><path d="M17 1C8.2 1 1 8 1 16.7 1 28.4 17 41 17 41s16-12.6 16-24.3C33 8 25.8 1 17 1z" fill="#3d2314" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16.5" r="6" fill="#fff"/></svg>',
  iconSize: [34, 42],
  iconAnchor: [17, 41]
});

/**
 * The customer marks where to deliver: by tapping the map, dragging the pin, searching a place or using GPS.
 *   spot            — { lat, lng } or null
 *   address         — name of the place, filled in from the spot; the customer can add directions to it
 *   onSpotChange, onAddressChange
 */
const DeliveryMap = ({ spot, address, onSpotChange, onAddressChange }) => {
  const [problem, setProblem] = useState("");
  const [locating, setLocating] = useState(false);
  const [namingSpot, setNamingSpot] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [searchedOnline, setSearchedOnline] = useState(false);

  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const searchRef = useRef(null);
  const latestSearch = useRef(0);
  const latestName = useRef(0); // a place name that arrives late never replaces a newer one, or typed text

  const pick = (lat, lng, placeName = "") => {
    const next = { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
    if (!isInsideDeliveryArea(next)) {
      setProblem(OUTSIDE_MESSAGE);
      // A pin dragged out of the city goes back to where it was
      if (markerRef.current && spot) markerRef.current.setLatLng([spot.lat, spot.lng]);
      return false;
    }
    setProblem("");
    onSpotChange(next);
    onAddressChange(placeName || getNearestAddisPlace(next.lat, next.lng));
    const request = ++latestName.current;
    setNamingSpot(!placeName);
    if (!placeName) {
      reverseGeocodeCoordinates(next.lat, next.lng).then((name) => {
        if (request !== latestName.current) return;
        onAddressChange(name);
        setNamingSpot(false);
      });
    }
    return true;
  };
  // The map keeps one listener, which always needs the newest version of pick
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    const map = L.map(boxRef.current, {
      center: spot ? [spot.lat, spot.lng] : ADDIS_CENTER,
      zoom: spot ? CLOSE_ZOOM : 12,
      minZoom: 10,
      scrollWheelZoom: false // so scrolling the page never gets stuck on the map
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);
    map.on("click", (e) => {
      const placed = pickRef.current(e.latlng.lat, e.latlng.lng);
      // A tap on the far-out map is rough: come closer so the pin can be fine-tuned
      if (placed && map.getZoom() < CLOSE_ZOOM - 1) map.setView(e.latlng, CLOSE_ZOOM);
    });
    mapRef.current = map;

    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(boxRef.current);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin on the chosen spot
  useEffect(() => {
    if (!mapRef.current || !spot) return;
    if (markerRef.current) {
      markerRef.current.setLatLng([spot.lat, spot.lng]);
      return;
    }
    const marker = L.marker([spot.lat, spot.lng], { icon: pinIcon, draggable: true, title: "Your delivery spot" }).addTo(mapRef.current);
    marker.on("dragend", () => {
      const at = marker.getLatLng();
      pickRef.current(at.lat, at.lng);
    });
    markerRef.current = marker;
  }, [spot]);

  useEffect(() => {
    const closeResults = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setShowResults(false);
    };
    document.addEventListener("mousedown", closeResults);
    return () => {
      document.removeEventListener("mousedown", closeResults);
    };
  }, []);

  // Typing looks in the built-in places; the online search only runs when the customer asks for it
  const search = async (text, online) => {
    const request = ++latestSearch.current;
    setSearching(online);
    setSearchedOnline(false);
    const found = await searchAddisPlaces(text, { online });
    if (request !== latestSearch.current) return;
    setResults(found.filter(isInsideDeliveryArea));
    setSearching(false);
    setSearchedOnline(online);
    setShowResults(Boolean(text.trim()));
  };

  const handleSearch = (text) => {
    setQuery(text);
    search(text, false);
  };

  const chooseResult = (place) => {
    setShowResults(false);
    setQuery(place.title);
    if (pick(place.lat, place.lng, `${place.title}, ${place.subtitle}`)) mapRef.current?.setView([place.lat, place.lng], CLOSE_ZOOM);
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setProblem("Your browser can't find your location. Please tap your spot on the map.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        if (pickRef.current(coords.latitude, coords.longitude)) {
          mapRef.current?.setView([coords.latitude, coords.longitude], CLOSE_ZOOM);
        }
      },
      () => {
        setLocating(false);
        setProblem("We could not get your location. Please tap your spot on the map, or search for a place.");
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  return (
    <div className="delivery-map">
      <div className="delivery-map-tools">
        <div className="delivery-map-search" ref={searchRef}>
          <input
            type="search"
            className="form-input"
            placeholder="Search a place, e.g. Bole Atlas"
            aria-label="Search a place in Addis Ababa"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            onFocus={() => results.length > 0 && setShowResults(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowResults(false);
              if (e.key !== "Enter") return;
              e.preventDefault(); // Enter must not send the order
              if (showResults && results[0]) chooseResult(results[0]);
              else if (query.trim().length >= 3 && !searching && !searchedOnline) search(query, true);
            }}
          />
          {showResults && (
            <div className="delivery-map-results">
              {results.length === 0 && searchedOnline && (
                <p className="delivery-map-empty">No place found. Tap your spot on the map instead.</p>
              )}
              {results.map((place) => (
                <button key={`${place.title}-${place.lat}-${place.lng}`} type="button" onClick={() => chooseResult(place)}>
                  <strong>📍 {place.title}</strong>
                  <span>{place.subtitle}</span>
                </button>
              ))}
              {!searchedOnline && query.trim().length >= 3 && (
                <button type="button" className="delivery-map-more" onClick={() => search(query, true)} disabled={searching}>
                  {searching ? "Searching…" : `🔎 Search more places for "${query.trim()}"`}
                </button>
              )}
            </div>
          )}
        </div>
        <button type="button" className="delivery-map-gps" onClick={useMyLocation} disabled={locating}>
          {locating ? "Finding you…" : "🎯 Use my location"}
        </button>
      </div>

      <div ref={boxRef} className="delivery-map-box" role="application" aria-label="Map of Addis Ababa. Tap to mark your delivery spot." />

      {problem ? (
        <p className="delivery-map-problem" role="alert">⚠️ {problem}</p>
      ) : (
        <p className="delivery-map-hint">
          {spot ? "Drag the pin, or tap again, to move your spot." : "Tap the map to mark where we should deliver."}
        </p>
      )}

      {spot && (
        <label className="delivery-map-address">
          <span>
            Place and directions <span className="label-opt">{namingSpot ? "(finding the name…)" : "(add your building, floor or a landmark)"}</span>
          </span>
          <input
            type="text"
            className="form-input"
            value={address}
            maxLength={300}
            placeholder="e.g. Bole Atlas, blue gate, 3rd floor"
            onChange={(e) => {
              latestName.current++;
              setNamingSpot(false);
              onAddressChange(e.target.value);
            }}
          />
        </label>
      )}
    </div>
  );
};

export default DeliveryMap;
