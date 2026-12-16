import { useState, useCallback, useEffect, useRef } from 'react';
import Map, { NavigationControl, Marker, GeolocateControl, Source, Layer } from 'react-map-gl/maplibre';
import type { MapLayerMouseEvent } from 'react-map-gl/maplibre';
import { MapPin, RotateCcw, Layers, Pencil, Trash2, Undo2 } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import * as turf from '@turf/turf';
import {
  FinishVertex,
  GhostPolygonGuide,
  LngLatPoint,
  PIN_CURSOR,
  closedPolygon,
  editableCorners,
  ghostEdges,
} from '@/components/map/polygonDrawing';

const SATELLITE_STYLE = {
  version: 8 as const,
  sources: {
    'esri-satellite': {
      type: 'raster' as const,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: 'Tiles &copy; Esri &mdash; Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
    }
  },
  layers: [{
    id: 'esri-satellite-layer',
    type: 'raster' as const,
    source: 'esri-satellite',
    minzoom: 0,
    maxzoom: 20
  }]
};

const BASIC_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

interface Props {
  updateGeoJSON: (geoJSON: any) => void;
  uploadedGeoJSON: any;
  mode: 'point' | 'polygon';
}

// Coordinate Input Component
const CoordinateInput = ({ manualCoords, onCoordChange, onSetCoordinates }) => {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Latitude
          </label>
          <input
            type="text"
            name="latitude"
            value={manualCoords.latitude}
            onChange={onCoordChange}
            placeholder="0"
            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-colors"
            style={{ color: '#262626' }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Longitude
          </label>
          <input
            type="text"
            name="longitude"
            value={manualCoords.longitude}
            onChange={onCoordChange}
            placeholder="0"
            style={{ color: '#262626' }}
            className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent transition-colors"
          />
        </div>
      </div>
      <button
        onClick={onSetCoordinates}
        type="button"
        className={`w-full border-none  text-white px-5 py-2 rounded text-sm font-medium cursor-pointer transition-all duration-200 flex items-center justify-center gap-2 hover:shadow-md ${manualCoords.latitude == '' || manualCoords.longitude === ''
          ? 'bg-gray-400 cursor-not-allowed'
          : 'bg-[#007A49] hover:bg-[#006B3F] shadow-sm hover:shadow-md'
          }`}

      >
        Set Location
      </button>
    </div>
  );
};

const UnifiedMapComponent = ({ updateGeoJSON, uploadedGeoJSON, mode }: Props) => {
  const mapRef = useRef(null);

  // Initial viewport settings
  const [viewState, setViewState] = useState({
    longitude: -100,
    latitude: 40,
    zoom: 3.5
  });

  // State for selected marker
  const [marker, setMarker] = useState(null);

  // State for polygon drawing
  const [drawingPolygon, setDrawingPolygon] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState([]);

  // GeoJSON state for storing the final data
  const [geoJSON, setGeoJSON] = useState(null);

  // State for manual coordinates input
  const [manualCoords, setManualCoords] = useState({
    latitude: '',
    longitude: ''
  });

  // State to track if we're displaying uploaded GeoJSON
  const [displayingUploadedGeoJSON, setDisplayingUploadedGeoJSON] = useState(false);

  // State to show manual coordinate input
  const [showManualInput, setShowManualInput] = useState(false);

  // State for area error
  const [areaError, setAreaError] = useState<string | null>(null);

  const [isSatellite, setIsSatellite] = useState(false);

  // Cursor position while drawing, for the ghost edges to the next corner
  const [hoverPoint, setHoverPoint] = useState<LngLatPoint | null>(null);

  // Max area in hectares
  const MAX_AREA_HECTARES = 1000000;

  // Effect to handle uploaded GeoJSON
  useEffect(() => {
    if (uploadedGeoJSON && uploadedGeoJSON !== geoJSON) {
      // Clear any existing manual selections
      setMarker(null);
      setPolygonPoints([]);
      setDrawingPolygon(false);
      setAreaError(null);

      // Validate area for polygon uploads
      try {
        const feature = uploadedGeoJSON.features ? uploadedGeoJSON.features[0] : uploadedGeoJSON;
        if (feature.type === 'Polygon' || feature.geometry?.type === 'Polygon') {
          const areaInSquareMeters = turf.area(uploadedGeoJSON);
          const areaInHectares = areaInSquareMeters / 10000;

          if (areaInHectares > MAX_AREA_HECTARES) {
            setAreaError(`Uploaded polygon exceeds maximum limit of ${MAX_AREA_HECTARES.toLocaleString()} hectares. Area: ${areaInHectares.toLocaleString(undefined, { maximumFractionDigits: 2 })} ha`);
            setDisplayingUploadedGeoJSON(false);
            setGeoJSON(null);
            return;
          }
        }
      } catch (error) {
        console.error('Error validating uploaded GeoJSON area:', error);
      }

      setGeoJSON(uploadedGeoJSON);
      setDisplayingUploadedGeoJSON(true);

      // Center map on uploaded GeoJSON
      try {
        const centroid = turf.centroid(uploadedGeoJSON);
        const [longitude, latitude] = centroid.geometry.coordinates;
        setViewState(prev => ({
          ...prev,
          longitude,
          latitude,
          zoom: 12
        }));
      } catch (error) {
        console.error('Error getting centroid:', error);
      }
    }
  }, [uploadedGeoJSON]);

  // Skip resetting on initial mount so existing location is preserved
  const isMountedRef = useRef(false);

  // Effect to reset states when mode changes
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    setMarker(null);
    setPolygonPoints([]);
    setDrawingPolygon(false);
    setGeoJSON(null);
    updateGeoJSON(null);
    setAreaError(null);
    if (displayingUploadedGeoJSON) {
      setDisplayingUploadedGeoJSON(false);
    }
  }, [mode]);




  // Polygon data as GeoJSON for drawing mode
  const drawingPolygonGeoJSON = {
    type: 'Polygon',
    coordinates: [
      polygonPoints.length >= 3
        ? [...polygonPoints.map(p => [p.longitude, p.latitude]), [polygonPoints[0].longitude, polygonPoints[0].latitude]]
        : polygonPoints.map(p => [p.longitude, p.latitude])
    ]
  };

  // Check if click is near the first point (to close polygon)
  const isNearFirstPoint = useCallback((lngLat, firstPoint) => {
    if (!firstPoint || !mapRef.current) return false;
    const map = (mapRef.current as any).getMap();
    const firstPixel = map.project([firstPoint.longitude, firstPoint.latitude]);
    const clickPixel = map.project([lngLat.lng, lngLat.lat]);
    const PIXEL_THRESHOLD = 20;
    const distance = Math.sqrt(
      Math.pow(clickPixel.x - firstPixel.x, 2) +
      Math.pow(clickPixel.y - firstPixel.y, 2)
    );
    return distance < PIXEL_THRESHOLD;
  }, []);

  // Finish the polygon: validate the area, then hand the shape to the parent
  const completePolygon = useCallback(() => {
    if (polygonPoints.length < 3) return;
    const completedPolygonGeoJSON = closedPolygon(polygonPoints);
    const areaInHectares = turf.area(completedPolygonGeoJSON) / 10000;
    if (areaInHectares > MAX_AREA_HECTARES) {
      setAreaError(`Area exceeds maximum limit of ${MAX_AREA_HECTARES.toLocaleString()} hectares. Current area: ${areaInHectares.toLocaleString(undefined, { maximumFractionDigits: 2 })} ha`);
      return;
    }
    setAreaError(null);
    setDrawingPolygon(false);
    setHoverPoint(null);
    setGeoJSON(completedPolygonGeoJSON);
    updateGeoJSON(completedPolygonGeoJSON);
  }, [polygonPoints, updateGeoJSON, MAX_AREA_HECTARES]);

  // A finished polygon (drawn here, or the saved one passed in) is only
  // changed through Edit or Delete, never by a stray click on the map.
  const polygonDone = mode === 'polygon' && !drawingPolygon && (polygonPoints.length > 0 || displayingUploadedGeoJSON);

  // Handle map click based on current mode
  const handleMapClick = useCallback(event => {
    const { lngLat, originalEvent } = event;

    // A click on the finish dot is handled by the dot itself
    const target = originalEvent?.target as HTMLElement | undefined;
    if (target?.closest?.('[data-completion-hint="true"]')) return;

    if (polygonDone) return;

    // Clear uploaded GeoJSON display when user starts manual selection
    if (displayingUploadedGeoJSON) {
      setDisplayingUploadedGeoJSON(false);
    }

    if (mode === 'point') {
      // Point mode: set a single marker
      const point = {
        longitude: lngLat.lng,
        latitude: lngLat.lat
      };

      setMarker(point);
      setManualCoords({
        longitude: lngLat.lng.toFixed(6),
        latitude: lngLat.lat.toFixed(6)
      });

      // Create and store Point GeoJSON
      const pointGeoJSON = {
        type: 'Point',
        coordinates: [lngLat.lng, lngLat.lat]
      };

      setGeoJSON(pointGeoJSON);
      updateGeoJSON(pointGeoJSON);

    } else if (mode === 'polygon') {
      // Polygon mode: add point to polygon
      if (!drawingPolygon) {
        // Start drawing polygon
        setDrawingPolygon(true);
        setPolygonPoints([{ longitude: lngLat.lng, latitude: lngLat.lat }]);
      } else {
        // Check if clicking near first point to close polygon (need at least 3 points)
        if (polygonPoints.length >= 3 && isNearFirstPoint(lngLat, polygonPoints[0])) {
          completePolygon();
        } else {
          // Continue adding points to polygon
          setPolygonPoints(prev => [...prev, { longitude: lngLat.lng, latitude: lngLat.lat }]);
        }
      }
    }
  }, [mode, drawingPolygon, displayingUploadedGeoJSON, polygonPoints, isNearFirstPoint, updateGeoJSON, polygonDone, completePolygon]);

  // Double-click finishes once there are 3 corners
  const handleMapDoubleClick = useCallback((event: MapLayerMouseEvent) => {
    if (mode === 'polygon' && drawingPolygon && polygonPoints.length >= 3) {
      event.preventDefault();
      completePolygon();
    }
  }, [mode, drawingPolygon, polygonPoints.length, completePolygon]);

  // Undo: take back the last corner placed
  const undoLastPoint = useCallback(() => {
    if (!drawingPolygon || polygonPoints.length === 0) return;
    const next = polygonPoints.slice(0, -1);
    setPolygonPoints(next);
    setAreaError(null);
    if (next.length === 0) setDrawingPolygon(false);
  }, [drawingPolygon, polygonPoints]);

  // Ctrl/Cmd+Z undoes the last corner while drawing
  useEffect(() => {
    if (mode !== 'polygon' || !drawingPolygon) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoLastPoint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, drawingPolygon, undoLastPoint]);

  // Corners of the saved shape, when it is one polygon that can be reopened
  const uploadedCorners = displayingUploadedGeoJSON ? editableCorners(geoJSON) : null;

  // Edit: reopen the finished polygon (or the saved one) with its corners
  // kept, so Undo works again. The selection is empty until it is finished.
  const editPolygon = () => {
    const corners = displayingUploadedGeoJSON ? uploadedCorners : polygonPoints;
    if (!corners || corners.length === 0) return;
    setDisplayingUploadedGeoJSON(false);
    setPolygonPoints(corners);
    setDrawingPolygon(true);
    setAreaError(null);
    setGeoJSON(null);
    updateGeoJSON(null);
  };

  // Delete: remove the whole polygon
  const resetPolygon = () => {
    setDisplayingUploadedGeoJSON(false);
    setHoverPoint(null);
    setDrawingPolygon(false);
    setPolygonPoints([]);
    setGeoJSON(null);
    updateGeoJSON(null);
    setAreaError(null);
  };

  // Handle manual coordinate input
  const handleCoordChange = (e) => {
    const { name, value } = e.target;
    setManualCoords({
      ...manualCoords,
      [name]: value
    });
  };

  // Set marker from manual coordinates
  const handleSetCoordinates = () => {
    const lng = parseFloat(manualCoords.longitude);
    const lat = parseFloat(manualCoords.latitude);

    if (isNaN(lng) || isNaN(lat) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setAreaError('Invalid coordinates. Latitude must be -90 to 90, longitude -180 to 180.');
      return;
    }

    setAreaError(null);

    // Clear uploaded GeoJSON display when using manual coordinates
    if (displayingUploadedGeoJSON) {
      setDisplayingUploadedGeoJSON(false);
    }

    setMarker({ longitude: lng, latitude: lat });
    setViewState({ ...viewState, longitude: lng, latitude: lat, zoom: Math.max(viewState.zoom, 10) });

    const pointGeoJSON = { type: 'Point', coordinates: [lng, lat] };
    setGeoJSON(pointGeoJSON);
    updateGeoJSON(pointGeoJSON);
  };

  // Add polygon point from manual coordinates
  const handleAddPolygonPoint = () => {
    const lng = parseFloat(manualCoords.longitude);
    const lat = parseFloat(manualCoords.latitude);

    if (!isNaN(lng) && !isNaN(lat)) {
      // Clear uploaded GeoJSON display when using manual coordinates
      if (displayingUploadedGeoJSON) {
        setDisplayingUploadedGeoJSON(false);
      }

      const point = {
        longitude: lng,
        latitude: lat
      };

      // If not drawing, start drawing
      if (!drawingPolygon) {
        setDrawingPolygon(true);
        setPolygonPoints([point]);
      } else {
        // Add point to existing polygon
        setPolygonPoints(prev => [...prev, point]);
      }

      // Update viewport to center on the new point
      setViewState({
        ...viewState,
        longitude: lng,
        latitude: lat,
        zoom: Math.max(viewState.zoom, 10)
      });

      // Clear the input fields after adding the point
      setManualCoords({
        latitude: '',
        longitude: ''
      });
    }
  };

  // Function to render uploaded GeoJSON
  const renderUploadedGeoJSON = () => {
    if (!displayingUploadedGeoJSON || !geoJSON) return null;

    try {
      // Resolve coordinates for point geometry (handles raw Point, Feature, or FeatureCollection)
      let pointCoords: number[] | null = null;

      if (geoJSON.type === 'Point') {
        pointCoords = geoJSON.coordinates;
      } else {
        const firstFeature = geoJSON.features ? geoJSON.features[0] : geoJSON;
        if (!firstFeature?.geometry) return null;

        if (firstFeature.geometry.type === 'Point') {
          pointCoords = firstFeature.geometry.coordinates;
        } else if (firstFeature.geometry.type === 'Polygon') {
          return (
            <Source id="uploaded-polygon" type="geojson" data={firstFeature as GeoJSON.Feature}>
              <Layer
                id="uploaded-polygon-fill"
                type="fill"
                paint={{
                  'fill-color': '#059669',
                  'fill-opacity': 0.2
                }}
              />
              <Layer
                id="uploaded-polygon-outline"
                type="line"
                paint={{
                  'line-color': '#059669',
                  'line-width': 3,
                  'line-dasharray': [2, 4]
                }}
              />
            </Source>
          );
        }
      }

      if (!pointCoords) return null;
      const [longitude, latitude] = pointCoords;
      return (
        <Marker longitude={longitude} latitude={latitude} anchor="bottom">
          <div className="relative">
            <MapPin color="#059669" size={28} className="drop-shadow-md" />
            <div className="absolute -bottom-1 left-1/2 transform -translate-x-1/2 w-2 h-2 bg-green-600 rounded-full animate-pulse"></div>
          </div>
        </Marker>
      );
    } catch (error) {
      console.error('Error rendering uploaded GeoJSON:', error);
      return null;
    }
  };

  return (
    <div className="relative w-full h-full">
      <Map
        ref={mapRef}
        {...viewState}
        onMove={evt => setViewState(evt.viewState)}
        mapStyle={isSatellite ? SATELLITE_STYLE : BASIC_STYLE}
        onClick={handleMapClick}
        onDblClick={handleMapDoubleClick}
        doubleClickZoom={!(mode === 'polygon' && drawingPolygon)}
        onMouseMove={mode === 'polygon' && drawingPolygon
          ? (e: MapLayerMouseEvent) => setHoverPoint({ longitude: e.lngLat.lng, latitude: e.lngLat.lat })
          : undefined}
        onMouseOut={() => setHoverPoint(null)}
        style={{ width: '100%', height: '100%' }}
        cursor={polygonDone ? undefined : PIN_CURSOR}
      >
        {/* Default navigation controls */}
        <NavigationControl position="bottom-right" />
        <GeolocateControl
          position="bottom-right"
          positionOptions={{ enableHighAccuracy: true }}
          trackUserLocation={true}
        />

        {/* Render uploaded GeoJSON */}
        {renderUploadedGeoJSON()}

        {/* Display marker if in point mode and marker exists (and not displaying uploaded) */}
        {mode === 'point' && marker && !displayingUploadedGeoJSON && (
          <Marker
            longitude={marker.longitude}
            latitude={marker.latitude}
            anchor="bottom"
            draggable
            onDragEnd={(event) => {
              const point = {
                longitude: event.lngLat.lng,
                latitude: event.lngLat.lat
              };

              setMarker(point);
              setManualCoords({
                longitude: event.lngLat.lng.toFixed(6),
                latitude: event.lngLat.lat.toFixed(6)
              });

              // Update GeoJSON for the dragged point
              const pointGeoJSON = {
                type: 'Point',
                coordinates: [event.lngLat.lng, event.lngLat.lat]
              }


              setGeoJSON(pointGeoJSON);
              updateGeoJSON(pointGeoJSON);
            }}
          >
            <div className="relative group">
              <MapPin
                color="#059669"
                size={28}
                className="drop-shadow-md transition-transform group-hover:scale-110 cursor-grab active:cursor-grabbing"
              />
              <div className="absolute -bottom-1 left-1/2 transform -translate-x-1/2 w-2 h-2 bg-green-600 rounded-full animate-pulse"></div>
              {/* Tooltip */}
              <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-black text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                Drag to move
              </div>
            </div>
          </Marker>
        )}

        {/* Display polygon if in polygon mode and there are points (and not displaying uploaded) */}
        {mode === 'polygon' && polygonPoints.length > 0 && !displayingUploadedGeoJSON && (
          <>
            {/* Render the polygon */}
            <Source id="drawing-polygon" type="geojson" data={drawingPolygonGeoJSON}>
              <Layer
                id="drawing-polygon-fill"
                type="fill"
                paint={{
                  'fill-color': drawingPolygon ? '#059669' : '#16a34a',
                  'fill-opacity': drawingPolygon ? 0.1 : 0.2
                }}
              />
              <Layer
                id="drawing-polygon-outline"
                type="line"
                paint={{
                  'line-color': drawingPolygon ? '#059669' : '#16a34a',
                  'line-width': drawingPolygon ? 2 : 3,
                  'line-dasharray': drawingPolygon ? [3, 3] : [1, 0]
                }}
              />
            </Source>

            {drawingPolygon && ghostEdges(polygonPoints, hoverPoint) && (
              <Source id="drawing-ghost-edges" type="geojson" data={ghostEdges(polygonPoints, hoverPoint)!}>
                <Layer
                  id="drawing-ghost-edges-line"
                  type="line"
                  paint={{ 'line-color': isSatellite ? '#ffffff' : '#059669', 'line-width': 1.5, 'line-opacity': 0.6, 'line-dasharray': [1, 2] }}
                />
              </Source>
            )}

            {/* Render markers for each vertex. Once the polygon can be closed,
                the first corner becomes a distinct finish target. */}
            {polygonPoints.map((point, index) => (
              <Marker
                key={index}
                longitude={point.longitude}
                latitude={point.latitude}
                anchor="center"
              >
                {index === 0 && drawingPolygon && polygonPoints.length >= 3 ? (
                  <FinishVertex onFinish={completePolygon} label />
                ) : (
                  <div className={`w-3 h-3 rounded-full border-2 border-white shadow-md ${drawingPolygon ? 'bg-green-500' : 'bg-green-600'}`} />
                )}
              </Marker>
            ))}
          </>
        )}
      </Map>

      {mode === 'polygon' && polygonPoints.length === 0 && !displayingUploadedGeoJSON && !showManualInput && <GhostPolygonGuide />}

      {/* Point Mode UI */}
      {mode === 'point' && (
        <>
          {/* Instruction or Selected Location Display */}
          {!marker && !displayingUploadedGeoJSON ? (
            <div className="absolute top-4 left-4 bg-white rounded-lg shadow-lg border border-gray-200 z-10 p-3">
              <p className="text-sm text-gray-600">Click on the map to select a location</p>
              <button
                type="button"
                onClick={() => setShowManualInput(!showManualInput)}
                className="mt-2 text-xs text-[#007A49] hover:underline"
              >
                {showManualInput ? 'Hide' : 'Or enter coordinates manually'}
              </button>
              {showManualInput && (
                <div className="mt-3 pt-3 border-t border-gray-100">
                  <CoordinateInput
                    manualCoords={manualCoords}
                    onCoordChange={handleCoordChange}
                    onSetCoordinates={handleSetCoordinates}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="absolute top-4 left-4 bg-white rounded-lg shadow-lg border border-gray-200 z-10 p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                  <span className="text-sm font-medium text-gray-900">Location Selected</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMarker(null);
                    setGeoJSON(null);
                    updateGeoJSON(null);
                    setManualCoords({ latitude: '', longitude: '' });
                    setDisplayingUploadedGeoJSON(false);
                  }}
                  className="text-gray-400 hover:text-gray-600 p-1"
                  title="Clear selection"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
              <div className="text-xs text-gray-600 space-y-1">
                <p>Lat: {marker?.latitude?.toFixed(6) || manualCoords.latitude}</p>
                <p>Lng: {marker?.longitude?.toFixed(6) || manualCoords.longitude}</p>
              </div>
              <p className="text-xs text-gray-400 mt-2">Drag marker to adjust</p>
            </div>
          )}
        </>
      )}

      {/* Polygon Mode UI */}
      {mode === 'polygon' && (
        <>
          {/* Before drawing or while drawing */}
          {(polygonPoints.length === 0 || drawingPolygon) && !displayingUploadedGeoJSON ? (
            <div className="absolute top-4 left-4 bg-white rounded-lg shadow-lg border border-gray-200 z-10 p-3 max-w-xs">
              {polygonPoints.length === 0 ? (
                <>
                  <p className="text-sm text-gray-600">Click on the map to place the first corner</p>
                  <p className="text-xs text-gray-400 mt-1">Maximum area: {MAX_AREA_HECTARES.toLocaleString()} hectares</p>
                  {areaError && (
                    <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded-md">
                      <p className="text-xs text-red-600 font-medium">{areaError}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowManualInput(!showManualInput)}
                    className="mt-2 text-xs text-[#007A49] hover:underline"
                  >
                    {showManualInput ? 'Hide' : 'Or enter coordinates manually'}
                  </button>
                  {showManualInput && (
                    <div className="mt-3 pt-3 border-t border-gray-100">
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Latitude</label>
                            <input
                              type="text"
                              name="latitude"
                              value={manualCoords.latitude}
                              onChange={handleCoordChange}
                              placeholder="0"
                              className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                              style={{ color: '#262626' }}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Longitude</label>
                            <input
                              type="text"
                              name="longitude"
                              value={manualCoords.longitude}
                              onChange={handleCoordChange}
                              placeholder="0"
                              className="w-full px-2 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
                              style={{ color: '#262626' }}
                            />
                          </div>
                        </div>
                        <button
                          onClick={handleAddPolygonPoint}
                          type="button"
                          disabled={manualCoords.latitude === '' || manualCoords.longitude === ''}
                          className={`w-full border-none text-white px-4 py-2 rounded text-sm font-medium transition-all ${
                            manualCoords.latitude === '' || manualCoords.longitude === ''
                              ? 'bg-gray-400 cursor-not-allowed'
                              : 'bg-[#007A49] hover:bg-[#006B3F] cursor-pointer'
                          }`}
                        >
                          Add Point
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 bg-yellow-500 rounded-full animate-pulse"></div>
                    <span className="text-sm font-medium text-gray-900">Drawing polygon</span>
                  </div>
                  <div className="text-xs text-gray-600 space-y-1">
                    <p>Corners: <span className="font-medium text-green-600">{polygonPoints.length}</span></p>
                    {polygonPoints.length < 3 ? (
                      <p className="text-gray-500">Add {3 - polygonPoints.length} more corner{3 - polygonPoints.length > 1 ? 's' : ''}</p>
                    ) : (
                      <p className="text-green-600 font-medium">Click the first corner (✓) or double-click to finish</p>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={completePolygon}
                      disabled={polygonPoints.length < 3}
                      className={`rounded px-2.5 py-1 text-xs font-medium text-white transition-colors ${
                        polygonPoints.length < 3 ? 'bg-gray-400 cursor-not-allowed' : 'bg-[#007A49] hover:bg-[#006B3F]'
                      }`}
                    >
                      Finish polygon
                    </button>
                    <button
                      type="button"
                      onClick={undoLastPoint}
                      title="Undo the last corner (Ctrl+Z)"
                      className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> Undo
                    </button>
                    <button
                      type="button"
                      onClick={resetPolygon}
                      title="Delete the whole polygon"
                      className="flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                  {areaError && (
                    <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded-md">
                      <p className="text-xs text-red-600 font-medium">{areaError}</p>
                      <p className="text-xs text-red-500 mt-1">Please draw a smaller area or remove some points.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : polygonDone ? (
            /* Polygon finished, drawn here or saved before */
            <div className="absolute top-4 left-4 bg-white rounded-lg shadow-lg border border-gray-200 z-10 p-3">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                <span className="text-sm font-medium text-gray-900">Polygon selected</span>
              </div>
              <div className="text-xs text-gray-600">
                <p>
                  {displayingUploadedGeoJSON
                    ? uploadedCorners ? `${uploadedCorners.length} corners` : 'Saved shape'
                    : `${polygonPoints.length} corners`}
                </p>
              </div>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={editPolygon}
                  disabled={displayingUploadedGeoJSON && !uploadedCorners}
                  title={displayingUploadedGeoJSON && !uploadedCorners
                    ? 'This shape has several parts or holes. Delete it to draw a new one.'
                    : 'Reopen the polygon to undo or add corners'}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={resetPolygon}
                  title="Delete the whole polygon"
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Status Indicator */}
      {
        displayingUploadedGeoJSON && (
          <div className="absolute top-4 right-4 bg-green-100 border border-green-300 text-green-800 px-3 py-2 rounded-lg shadow-md">
            <div className="flex items-center gap-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="font-medium">Uploaded location displayed</span>
            </div>
          </div>
        )
      }

      {/* Layer toggle */}
      <button
        type="button"
        onClick={() => setIsSatellite(prev => !prev)}
        title={isSatellite ? 'Switch to basic map' : 'Switch to satellite'}
        className="absolute bottom-2.5 left-2.5 z-10 bg-white border border-gray-300 rounded-md shadow-md p-1.5 hover:bg-gray-50 transition-colors flex items-center gap-1.5 text-xs font-medium text-gray-700"
      >
        <Layers className="w-4 h-4" />
        {isSatellite ? 'Basic' : 'Satellite'}
      </button>
    </div >
  );
};

export default UnifiedMapComponent;