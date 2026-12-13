/**
 * Real Working Interactive Map for Sonitpur District EV Charging Stations
 * - Renders a clean street & river base grid immediately (zero blank state)
 * - Overlays live OpenStreetMap tiles (Carto Voyager / OSM) using exact Web Mercator math
 * - Smooth touch pan (PanResponder), zoom (+/-), recenter GPS, and clickable station pins with labels
 */
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  PanResponder,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Station } from '../types/api';

interface InteractiveMapProps {
  stations: Station[];
  activeStationId: number | null;
  userLocation: { latitude: number; longitude: number };
  onSelectStation: (station: Station) => void;
  onCenterUserLocation?: () => void;
  onInteractionChange?: (interacting: boolean) => void;
  width: number;
  height?: number;
}

const TILE_SIZE = 256;

function latLonToWorldPixel(lat: number, lon: number, zoom: number) {
  const scale = Math.pow(2, zoom) * TILE_SIZE;
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  stations,
  activeStationId,
  userLocation,
  onSelectStation,
  onCenterUserLocation,
  onInteractionChange,
  width,
  height = 350,
}) => {
  const mapWidth = Math.max(280, width);
  const [zoom, setZoom] = useState<number>(12);
  const [center, setCenter] = useState<{ latitude: number; longitude: number }>({
    latitude: userLocation.latitude || 26.6528,
    longitude: userLocation.longitude || 92.7926,
  });
  const [panDelta, setPanDelta] = useState<{ dx: number; dy: number }>({
    dx: 0,
    dy: 0,
  });
  const [pinchScale, setPinchScale] = useState<number>(1);
  const [tileMode, setTileMode] = useState<'STREET' | 'VOYAGER'>('STREET');

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const centerRef = useRef(center);
  centerRef.current = center;
  const interactionCbRef = useRef(onInteractionChange);
  interactionCbRef.current = onInteractionChange;

  const stationIdsKey = useMemo(
    () => stations.map((s) => s.id).join(','),
    [stations]
  );

  // Focus map on active station when selection changes
  useEffect(() => {
    const active = stations.find((s) => s.id === activeStationId);
    if (active) {
      setCenter({ latitude: active.latitude, longitude: active.longitude });
      setPanDelta({ dx: 0, dy: 0 });
    }
  }, [activeStationId]);

  // Auto-fit map center & zoom when search/filter results change
  useEffect(() => {
    if (stations.length === 0) {
      setCenter({
        latitude: userLocation.latitude || 26.6528,
        longitude: userLocation.longitude || 92.7926,
      });
      setZoom(12);
      setPanDelta({ dx: 0, dy: 0 });
      return;
    }

    if (stations.length === 1) {
      setCenter({ latitude: stations[0].latitude, longitude: stations[0].longitude });
      setZoom(13);
      setPanDelta({ dx: 0, dy: 0 });
      return;
    }

    let minLat = stations[0].latitude;
    let maxLat = stations[0].latitude;
    let minLon = stations[0].longitude;
    let maxLon = stations[0].longitude;
    stations.forEach((s) => {
      if (s.latitude < minLat) minLat = s.latitude;
      if (s.latitude > maxLat) maxLat = s.latitude;
      if (s.longitude < minLon) minLon = s.longitude;
      if (s.longitude > maxLon) maxLon = s.longitude;
    });
    const span = Math.max(maxLat - minLat, maxLon - minLon);
    const nextZoom = span > 0.25 ? 11 : span > 0.1 ? 12 : span > 0.04 ? 13 : 14;
    setCenter({
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
    });
    setZoom(nextZoom);
    setPanDelta({ dx: 0, dy: 0 });
  }, [stationIdsKey]);

  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(zoom);
  const pinchScaleRef = useRef<number>(1);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length >= 2,
      onStartShouldSetPanResponderCapture: (evt) => evt.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponder: (evt, gesture) =>
        evt.nativeEvent.touches.length >= 2 ||
        Math.abs(gesture.dx) > 4 ||
        Math.abs(gesture.dy) > 4,
      onMoveShouldSetPanResponderCapture: (evt) => evt.nativeEvent.touches.length >= 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        interactionCbRef.current?.(true);
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = evt.nativeEvent.touches;
        if (touches.length >= 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          const dist = Math.hypot(dx, dy);
          if (pinchStartDistRef.current === null) {
            pinchStartDistRef.current = dist;
            pinchStartZoomRef.current = zoomRef.current;
          } else if (pinchStartDistRef.current > 0) {
            const ratio = Math.max(0.4, Math.min(3.0, dist / pinchStartDistRef.current));
            pinchScaleRef.current = ratio;
            setPinchScale(ratio);
          }
          return;
        }
        pinchStartDistRef.current = null;
        if (pinchScaleRef.current !== 1) {
          pinchScaleRef.current = 1;
          setPinchScale(1);
        }
        setPanDelta({ dx: gesture.dx, dy: gesture.dy });
      },
      onPanResponderRelease: (_, gesture) => {
        interactionCbRef.current?.(false);
        if (pinchStartDistRef.current !== null) {
          const ratio = pinchScaleRef.current;
          const deltaZoom = Math.round(Math.log2(ratio));
          const nextZ = Math.max(9, Math.min(16, pinchStartZoomRef.current + deltaZoom));
          pinchStartDistRef.current = null;
          pinchScaleRef.current = 1;
          setPinchScale(1);
          setZoom(nextZ);
          return;
        }
        if (Math.abs(gesture.dx) < 2 && Math.abs(gesture.dy) < 2) {
          setPanDelta({ dx: 0, dy: 0 });
          return;
        }
        const curZoom = zoomRef.current;
        const curCenter = centerRef.current;
        const curWorld = latLonToWorldPixel(curCenter.latitude, curCenter.longitude, curZoom);
        const nextWorldX = curWorld.x - gesture.dx;
        const nextWorldY = curWorld.y - gesture.dy;
        const scale = Math.pow(2, curZoom) * TILE_SIZE;
        const newLon = (nextWorldX / scale) * 360 - 180;
        const n = Math.PI - (2 * Math.PI * nextWorldY) / scale;
        const newLat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));

        setCenter({
          latitude: Math.max(-85, Math.min(85, newLat)),
          longitude: Math.max(-180, Math.min(180, newLon)),
        });
        setPanDelta({ dx: 0, dy: 0 });
      },
      onPanResponderTerminate: () => {
        interactionCbRef.current?.(false);
        pinchStartDistRef.current = null;
        pinchScaleRef.current = 1;
        setPinchScale(1);
        setPanDelta({ dx: 0, dy: 0 });
      },
    })
  ).current;

  const centerWorld = latLonToWorldPixel(center.latitude, center.longitude, zoom);
  const viewTopLeftX = centerWorld.x - mapWidth / 2 - panDelta.dx;
  const viewTopLeftY = centerWorld.y - height / 2 - panDelta.dy;

  const minTileX = Math.floor(viewTopLeftX / TILE_SIZE);
  const maxTileX = Math.floor((viewTopLeftX + mapWidth) / TILE_SIZE);
  const minTileY = Math.floor(viewTopLeftY / TILE_SIZE);
  const maxTileY = Math.floor((viewTopLeftY + height) / TILE_SIZE);
  const maxIndex = Math.pow(2, zoom) - 1;

  const tiles: Array<{ key: string; left: number; top: number; url: string }> = [];
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    if (ty < 0 || ty > maxIndex) continue;
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const wrappedX = ((tx % (maxIndex + 1)) + (maxIndex + 1)) % (maxIndex + 1);
      const sub = ['a', 'b', 'c', 'd'][Math.abs(wrappedX + ty) % 4];
      const url =
        tileMode === 'STREET'
          ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${ty}/${wrappedX}`
          : `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${wrappedX}/${ty}@2x.png`;
      tiles.push({
        key: `${zoom}-${wrappedX}-${ty}-${tileMode}`,
        left: tx * TILE_SIZE - viewTopLeftX,
        top: ty * TILE_SIZE - viewTopLeftY,
        url,
      });
    }
  }

  const worldToScreen = (lat: number, lon: number) => {
    const pt = latLonToWorldPixel(lat, lon, zoom);
    return {
      x: pt.x - viewTopLeftX,
      y: pt.y - viewTopLeftY,
    };
  };

  const userPt = worldToScreen(userLocation.latitude, userLocation.longitude);
  const activeStationObj = stations.find((s) => s.id === activeStationId) || stations[0] || null;
  const activePt = activeStationObj
    ? worldToScreen(activeStationObj.latitude, activeStationObj.longitude)
    : null;
  const routeSegment = useMemo(() => {
    if (!activePt) return null;
    const dx = activePt.x - userPt.x;
    const dy = activePt.y - userPt.y;
    const length = Math.hypot(dx, dy);
    if (length < 8) return null;
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    return {
      left: (userPt.x + activePt.x) / 2 - length / 2,
      top: (userPt.y + activePt.y) / 2 - 1.5,
      width: length,
      angleDeg,
    };
  }, [userPt.x, userPt.y, activePt?.x, activePt?.y]);

  const handleCenterOnUser = () => {
    setCenter({
      latitude: userLocation.latitude || 26.6528,
      longitude: userLocation.longitude || 92.7926,
    });
    setPanDelta({ dx: 0, dy: 0 });
    setZoom(13);
    onCenterUserLocation?.();
  };

  return (
    <View style={[styles.container, { width: mapWidth, height }]} {...panResponder.panHandlers}>
      {/* Clean Instant Base Map Backdrop (always visible even before tiles load) */}
      <View style={styles.fallbackCanvas} pointerEvents="none">
        <View style={styles.parkPatch1} />
        <View style={styles.parkPatch2} />
        <View style={styles.riverBand} />
        <View style={[styles.gridRoadH, { top: '28%' }]} />
        <View style={[styles.gridRoadH, { top: '56%' }]} />
        <View style={[styles.gridRoadH, { top: '76%' }]} />
        <View style={[styles.gridRoadV, { left: '30%' }]} />
        <View style={[styles.gridRoadV, { left: '64%' }]} />
        <Text style={styles.riverLabel}>Brahmaputra River</Text>
      </View>

      {/* Live Esri Street / CartoDB Voyager Free Slippy Map Tiles */}
      <View
        style={[
          StyleSheet.absoluteFill,
          pinchScale !== 1 && { transform: [{ scale: pinchScale }] },
        ]}
        pointerEvents="none"
      >
        {tiles.map((t) => (
          <Image
            key={t.key}
            source={{ uri: t.url }}
            onError={() => {
              if (tileMode === 'STREET') setTileMode('VOYAGER');
            }}
            style={{
              position: 'absolute',
              left: t.left,
              top: t.top,
              width: TILE_SIZE,
              height: TILE_SIZE,
            }}
            resizeMode="cover"
          />
        ))}
      </View>

      {/* Route Line From Driver GPS to Active Station */}
      {routeSegment && (
        <View
          pointerEvents="none"
          style={[
            styles.routeLine,
            {
              left: routeSegment.left,
              top: routeSegment.top,
              width: routeSegment.width,
              transform: [{ rotate: `${routeSegment.angleDeg}deg` }],
            },
          ]}
        />
      )}

      {/* Top-Left District Badge */}
      <View style={styles.regionPill} pointerEvents="none">
        <Ionicons name="navigate-circle" size={15} color="#16A34A" />
        <Text style={styles.regionText}>Sonitpur District, Assam</Text>
      </View>

      {/* Top-Right Map Style & Station Count Pills */}
      <TouchableOpacity
        style={styles.countPill}
        onPress={() => setTileMode((m) => (m === 'STREET' ? 'VOYAGER' : 'STREET'))}
        activeOpacity={0.85}
      >
        <Ionicons name="layers-outline" size={13} color="#16A34A" />
        <Text style={styles.countText}>
          {tileMode === 'STREET' ? 'Street Map' : 'Clean Map'} • {stations.length}
        </Text>
      </TouchableOpacity>

      {/* User GPS Marker */}
      {userPt.x > -30 &&
        userPt.x < mapWidth + 30 &&
        userPt.y > -30 &&
        userPt.y < height + 30 && (
          <View
            style={[styles.userHalo, { left: userPt.x - 18, top: userPt.y - 18 }]}
            pointerEvents="none"
          >
            <View style={styles.userDot} />
          </View>
        )}

      {/* Interactive EV Station Pins */}
      {stations.map((station) => {
        const pt = worldToScreen(station.latitude, station.longitude);
        if (pt.x < -40 || pt.x > mapWidth + 40 || pt.y < -45 || pt.y > height + 30) {
          return null;
        }
        const isActive = station.id === activeStationId;
        return (
          <TouchableOpacity
            key={station.id}
            style={[
              styles.pinWrap,
              { left: pt.x - 24, top: pt.y - 40, zIndex: isActive ? 25 : 10 },
            ]}
            onPress={() => onSelectStation(station)}
            activeOpacity={0.85}
          >
            <View style={[styles.pinBubble, isActive && styles.pinBubbleActive]}>
              <Ionicons
                name="flash"
                size={14}
                color="#FFFFFF"
              />
              <Text style={styles.pinCount}>
                {station.available_batteries}
              </Text>
            </View>
            <View
              style={[
                styles.pinPointer,
                isActive && { borderTopColor: '#0F172A' },
              ]}
            />
            {isActive && (
              <View style={styles.pinLabelTag}>
                <Text style={styles.pinLabelText} numberOfLines={1}>
                  {station.city}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}

      {/* Right Zoom & Recenter Controls */}
      <View style={styles.controlsCol}>
        <TouchableOpacity
          style={styles.ctrlBtn}
          onPress={() => setZoom((z) => Math.min(16, z + 1))}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={18} color="#0F172A" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.ctrlBtn}
          onPress={() => setZoom((z) => Math.max(9, z - 1))}
          activeOpacity={0.8}
        >
          <Ionicons name="remove" size={18} color="#0F172A" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.ctrlBtn}
          onPress={handleCenterOnUser}
          activeOpacity={0.8}
        >
          <Ionicons name="locate" size={18} color="#16A34A" />
        </TouchableOpacity>
      </View>

      <View style={styles.attribution} pointerEvents="none">
        <Text style={styles.attributionText}>
          {tileMode === 'STREET' ? '© Esri Street Map (Free)' : '© Carto / OpenStreetMap'}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#EAF0EC',
    position: 'relative',
  },
  fallbackCanvas: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#EDF2EE',
  },
  parkPatch1: {
    position: 'absolute',
    top: 30,
    left: 24,
    width: 140,
    height: 95,
    borderRadius: 28,
    backgroundColor: '#DDF0E0',
  },
  parkPatch2: {
    position: 'absolute',
    top: 110,
    right: 30,
    width: 120,
    height: 90,
    borderRadius: 24,
    backgroundColor: '#DDF0E0',
  },
  riverBand: {
    position: 'absolute',
    bottom: 0,
    left: -20,
    right: -20,
    height: 58,
    backgroundColor: '#CFE8F7',
    transform: [{ rotate: '-3deg' }],
  },
  riverLabel: {
    position: 'absolute',
    bottom: 18,
    left: 95,
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
    opacity: 0.7,
  },
  gridRoadH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 8,
    backgroundColor: '#FFFFFF',
    opacity: 0.9,
  },
  gridRoadV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: '#FFFFFF',
    opacity: 0.9,
  },
  regionPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 30,
  },
  regionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  countPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 30,
  },
  countText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  userHalo: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(37, 99, 235, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  userDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#2563EB',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  pinWrap: {
    position: 'absolute',
    alignItems: 'center',
    width: 48,
  },
  pinBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#16A34A',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 4,
  },
  pinBubbleActive: {
    backgroundColor: '#0F172A',
    transform: [{ scale: 1.12 }],
  },
  pinCount: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  pinPointer: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#16A34A',
    marginTop: -1,
  },
  pinLabelTag: {
    marginTop: 2,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pinLabelText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  controlsCol: {
    position: 'absolute',
    right: 12,
    bottom: 14,
    gap: 8,
    zIndex: 30,
  },
  ctrlBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 3,
  },
  attribution: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  attributionText: {
    fontSize: 9.5,
    color: '#475569',
    fontWeight: '600',
  },
  routeLine: {
    position: 'absolute',
    height: 3,
    backgroundColor: 'rgba(22, 163, 74, 0.72)',
    borderRadius: 2,
    zIndex: 4,
  },
});
