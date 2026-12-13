/**
 * Google-Maps-Inspired EV Station Profile Sheet
 * - Station title, 5-star rating, Open 24h status, distance & ETA
 * - Action pill strip: Book Slot (primary), Directions, Bays, Share
 * - Horizontal rounded Station Photo Gallery (featuring uploaded 97076517.avif + EV hub photos)
 * - Underline tabs: Overview ("Know before you go" card + address/operator), Bays (live slots), Reviews, About
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  ImageSourcePropType,
  PanResponder,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';

import { stationApi } from '../services/api';
import { Station, StationAvailability } from '../types/api';

const STATION_PHOTOS: Array<{
  key: string;
  label: string;
  source: ImageSourcePropType;
}> = [
  {
    key: 'hero',
    label: 'Fast Charging Bays',
    source: require('../../assets/stations/station-hero.jpg'),
  },
  {
    key: 'canopy',
    label: 'Canopy Chargers',
    source: require('../../assets/stations/station-canopy.jpg'),
  },
  {
    key: 'swap',
    label: 'Automated Swap Platform',
    source: require('../../assets/stations/station-swap-bay.jpg'),
  },
  {
    key: 'interchange',
    label: 'Battery Swap Kiosk',
    source: require('../../assets/stations/station-interchange.jpg'),
  },
];

export const STATION_THUMBNAIL = STATION_PHOTOS[0].source;

const PALETTE = {
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E2E8F0',
  divider: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#16A34A',
  primaryDark: '#15803D',
  primarySoft: '#F0FDF4',
  primaryBorder: '#BBF7D0',
  info: '#2563EB',
  infoSoft: '#EFF6FF',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
};

interface StationProfileSheetProps {
  station: Station | null;
  distanceKm?: number | null;
  onClose: () => void;
  onBookSlot: (station: Station) => void;
  onDirections: (station: Station) => void;
}

type SheetTab = 'OVERVIEW' | 'BAYS' | 'REVIEWS' | 'ABOUT';

export const StationProfileSheet: React.FC<StationProfileSheetProps> = ({
  station,
  distanceKm,
  onClose,
  onBookSlot,
  onDirections,
}) => {
  const [activeTab, setActiveTab] = useState<SheetTab>('OVERVIEW');
  const [saved, setSaved] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<ImageSourcePropType | null>(
    null
  );
  const translateY = useRef(new Animated.Value(720)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const scrollOffsetY = useRef(0);

  useEffect(() => {
    if (station) {
      scrollOffsetY.current = 0;
      translateY.setValue(420);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 24,
          stiffness: 260,
          mass: 0.85,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [station?.id, translateY, backdropOpacity]);

  const dismissWithSlide = () => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 760,
        duration: 190,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
    });
  };

  const resetSheetPosition = () => {
    Animated.spring(translateY, {
      toValue: 0,
      damping: 20,
      stiffness: 260,
      useNativeDriver: true,
    }).start();
  };

  const handlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 2 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        translateY.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.55) {
          dismissWithSlide();
        } else {
          resetSheetPosition();
        }
      },
      onPanResponderTerminate: resetSheetPosition,
    })
  ).current;

  const sheetPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) =>
        scrollOffsetY.current <= 2 && g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
      onPanResponderMove: (_, g) => {
        translateY.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.55) {
          dismissWithSlide();
        } else {
          resetSheetPosition();
        }
      },
      onPanResponderTerminate: resetSheetPosition,
    })
  ).current;

  const { data: availability, isLoading: baysLoading } =
    useQuery<StationAvailability>({
      queryKey: ['stationAvailability', station?.id],
      queryFn: () => stationApi.getStationAvailability(station!.id),
      enabled: Boolean(station?.id),
      staleTime: 10000,
    });

  if (!station) return null;

  const isActive = station.status === 'ACTIVE';
  const etaMins =
    distanceKm !== null && distanceKm !== undefined
      ? Math.max(4, Math.round(distanceKm * 2.2))
      : null;

  const orderedPhotos = [
    STATION_PHOTOS[0],
    ...STATION_PHOTOS.slice(1).map(
      (_, i) =>
        STATION_PHOTOS[1 + ((i + (station.id % 3)) % (STATION_PHOTOS.length - 1))]
    ),
  ];

  const handleShare = async () => {
    try {
      await Share.share({
        message: `${station.name} — ${station.address}, ${station.city} (${station.available_batteries} EV battery slots ready). Maps: https://www.google.com/maps/search/?api=1&query=${station.latitude},${station.longitude}`,
      });
    } catch {
      // Ignore share cancellation
    }
  };

  const slots = availability?.slots || [];

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={styles.dismissArea} onPress={dismissWithSlide} />
      </Animated.View>

      <Animated.View
        style={[styles.sheet, { transform: [{ translateY }] }]}
        {...sheetPanResponder.panHandlers}
      >
          {/* Draggable Handle + Pinned Header */}
          <View {...handlePanResponder.panHandlers}>
            <View style={styles.handleWrap}>
              <View style={styles.handleBar} />
            </View>

            <View style={styles.pinnedHeaderRow}>
              <Text style={styles.stationTitle} numberOfLines={2}>
                {station.name}
              </Text>
              <View style={styles.iconActions}>
                <TouchableOpacity
                  style={styles.circleIconBtn}
                  onPress={() => setSaved((s) => !s)}
                >
                  <Ionicons
                    name={saved ? 'bookmark' : 'bookmark-outline'}
                    size={18}
                    color={saved ? PALETTE.primary : PALETTE.text}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.circleIconBtn}
                  onPress={handleShare}
                >
                  <Ionicons
                    name="share-social-outline"
                    size={18}
                    color={PALETTE.text}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.circleIconBtn}
                  onPress={dismissWithSlide}
                >
                  <Ionicons name="close" size={19} color={PALETTE.text} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <ScrollView
            bounces={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollOffsetY.current = e.nativeEvent.contentOffset.y;
            }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >

            {/* Rating + Category + Hours */}
            <View style={styles.ratingRow}>
              <Text style={styles.ratingNum}>4.9</Text>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Ionicons key={n} name="star" size={13} color="#F59E0B" />
                ))}
              </View>
              <Text style={styles.ratingCount}>(28)</Text>
            </View>

            <Text style={styles.categoryText}>
              Electric vehicle charging &amp; BaaS swap station
            </Text>

            <View style={styles.hoursRow}>
              <Text
                style={[
                  styles.openText,
                  !isActive && { color: PALETTE.amber },
                ]}
              >
                {isActive ? 'Open 24 hours' : station.status}
              </Text>
              {distanceKm !== null && distanceKm !== undefined && (
                <Text style={styles.distanceInline}>
                  {' '}
                  • {distanceKm} km ({etaMins} min)
                </Text>
              )}
            </View>

            {/* Action Pills Row (Google Maps style with Book Slot CTA) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.actionPillsRow}
            >
              <TouchableOpacity
                style={[
                  styles.primaryActionPill,
                  !isActive && { backgroundColor: '#94A3B8' },
                ]}
                onPress={() => {
                  onClose();
                  onBookSlot(station);
                }}
                activeOpacity={0.85}
              >
                <Ionicons name="flash" size={16} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>
                  {isActive ? 'Book Slot' : 'Unavailable'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryActionPill}
                onPress={() => onDirections(station)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="navigate-outline"
                  size={16}
                  color={PALETTE.primaryDark}
                />
                <Text style={styles.secondaryActionText}>Directions</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryActionPill}
                onPress={() => setActiveTab('BAYS')}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="battery-charging-outline"
                  size={16}
                  color={PALETTE.primaryDark}
                />
                <Text style={styles.secondaryActionText}>
                  {station.available_batteries}/{station.total_slots} Ready
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryActionPill}
                onPress={handleShare}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="share-outline"
                  size={16}
                  color={PALETTE.primaryDark}
                />
                <Text style={styles.secondaryActionText}>Share</Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Horizontal Rounded Station Photos Carousel */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.galleryRow}
            >
              {orderedPhotos.map((photo, idx) => (
                <TouchableOpacity
                  key={photo.key}
                  style={styles.galleryCard}
                  onPress={() => setPreviewPhoto(photo.source)}
                  activeOpacity={0.9}
                >
                  <Image
                    source={photo.source}
                    style={styles.galleryImage}
                    resizeMode="cover"
                  />
                  <View style={styles.galleryBadge}>
                    <Text style={styles.galleryBadgeText}>
                      {idx + 1}/{orderedPhotos.length} • {photo.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Underline Navigation Tabs */}
            <View style={styles.tabsBar}>
              {(
                [
                  { key: 'OVERVIEW', label: 'Overview' },
                  { key: 'BAYS', label: `Bays (${station.total_slots})` },
                  { key: 'REVIEWS', label: 'Reviews' },
                  { key: 'ABOUT', label: 'About' },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[styles.tabItem, selected && styles.tabItemActive]}
                    onPress={() => setActiveTab(tab.key)}
                  >
                    <Text
                      style={[
                        styles.tabText,
                        selected && styles.tabTextActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Tab 1: Overview */}
            {activeTab === 'OVERVIEW' && (
              <View style={styles.tabSection}>
                {/* "Know before you go" Highlight Card */}
                <View style={styles.knowBeforeCard}>
                  <View style={styles.knowBeforeTop}>
                    <Ionicons
                      name="sparkles"
                      size={15}
                      color={PALETTE.primaryDark}
                    />
                    <Text style={styles.knowBeforeTitle}>
                      Know before you go
                    </Text>
                    <View style={styles.liveTag}>
                      <Text style={styles.liveTagText}>Live</Text>
                    </View>
                  </View>
                  <Text style={styles.knowBeforeDesc}>
                    Conveniently located at {station.address}, {station.city}.{' '}
                    {station.available_batteries} charged battery pack(s) are
                    ready for instant swap and {station.charging_batteries}{' '}
                    bays are actively fast-charging.
                  </Text>
                </View>

                <View style={styles.infoListCard}>
                  <View style={styles.infoRow}>
                    <Ionicons
                      name="location-outline"
                      size={18}
                      color={PALETTE.primary}
                    />
                    <Text style={styles.infoText}>
                      {station.address}, {station.city}, {station.state}
                    </Text>
                  </View>

                  <View style={styles.infoDivider} />

                  <View style={styles.infoRow}>
                    <Ionicons
                      name="person-circle-outline"
                      size={18}
                      color={PALETTE.primary}
                    />
                    <Text style={styles.infoText}>
                      Station Operator:{' '}
                      {station.operator_name || 'Sonitpur Grid Operator'}
                    </Text>
                  </View>

                  <View style={styles.infoDivider} />

                  <View style={styles.infoRow}>
                    <Ionicons
                      name="battery-full-outline"
                      size={18}
                      color={PALETTE.primary}
                    />
                    <Text style={styles.infoText}>
                      Supported Packs:{' '}
                      {station.supported_battery_types?.join(', ') ||
                        'LFP_48V_30AH'}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Tab 2: Live Bays */}
            {activeTab === 'BAYS' && (
              <View style={styles.tabSection}>
                {baysLoading ? (
                  <ActivityIndicator
                    color={PALETTE.primary}
                    style={{ marginVertical: 24 }}
                  />
                ) : slots.length > 0 ? (
                  <View style={styles.baysGrid}>
                    {slots.map((sl) => {
                      const isReady = sl.status === 'AVAILABLE';
                      const isCharging = sl.status === 'CHARGING';
                      const isFault = sl.status === 'FAULT';
                      return (
                        <View key={sl.id} style={styles.bayMiniCard}>
                          <View style={styles.bayMiniTop}>
                            <Text style={styles.bayNum}>
                              Bay #{sl.slot_number}
                            </Text>
                            <View
                              style={[
                                styles.bayStatusChip,
                                {
                                  backgroundColor: isReady
                                    ? PALETTE.primarySoft
                                    : isCharging
                                    ? PALETTE.infoSoft
                                    : isFault
                                    ? PALETTE.dangerSoft
                                    : PALETTE.surfaceMuted,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.bayStatusText,
                                  {
                                    color: isReady
                                      ? PALETTE.primaryDark
                                      : isCharging
                                      ? PALETTE.info
                                      : isFault
                                      ? PALETTE.danger
                                      : PALETTE.textMuted,
                                  },
                                ]}
                              >
                                {sl.status}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.baySoc}>
                            {sl.battery_soc !== null &&
                            sl.battery_soc !== undefined
                              ? `${Math.round(sl.battery_soc)}% SOC`
                              : 'Empty Slot'}
                          </Text>
                          {sl.battery_uid ? (
                            <Text style={styles.bayUid}>{sl.battery_uid}</Text>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyTabText}>
                    No bay telemetry available.
                  </Text>
                )}
              </View>
            )}

            {/* Tab 3: Reviews */}
            {activeTab === 'REVIEWS' && (
              <View style={styles.tabSection}>
                {[
                  {
                    author: 'Arjun Sharma',
                    time: '2 days ago',
                    text: 'Fast 2-minute battery swap right off the Tezpur road. Charged pack was at 98% SOC.',
                  },
                  {
                    author: 'Bhaskarjyoti Bora',
                    time: '1 week ago',
                    text: 'Helpful operator on duty and clean covered charging bays. Reliable even at night.',
                  },
                ].map((rev) => (
                  <View key={rev.author} style={styles.reviewCard}>
                    <View style={styles.reviewHead}>
                      <Text style={styles.reviewAuthor}>{rev.author}</Text>
                      <Text style={styles.reviewTime}>{rev.time}</Text>
                    </View>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Ionicons
                          key={n}
                          name="star"
                          size={12}
                          color="#F59E0B"
                        />
                      ))}
                    </View>
                    <Text style={styles.reviewText}>{rev.text}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* Tab 4: About */}
            {activeTab === 'ABOUT' && (
              <View style={styles.tabSection}>
                <View style={styles.infoListCard}>
                  {[
                    '24/7 Automated BaaS Swap & Fast Charging',
                    'Layer-5 Thermal & Voltage BMS Safety Interlocks',
                    'Mobile Roadside Rescue Dispatch Hub',
                    `Coordinates: ${station.latitude.toFixed(4)}, ${station.longitude.toFixed(4)}`,
                  ].map((feat, idx) => (
                    <View key={feat}>
                      {idx > 0 && <View style={styles.infoDivider} />}
                      <View style={styles.infoRow}>
                        <Ionicons
                          name="checkmark-circle"
                          size={17}
                          color={PALETTE.primary}
                        />
                        <Text style={styles.infoText}>{feat}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Persistent Bottom Booking Bar */}
          <View style={styles.stickyFooter}>
            <TouchableOpacity
              style={[
                styles.footerBookBtn,
                !isActive && { backgroundColor: '#94A3B8' },
              ]}
              onPress={() => {
                onClose();
                onBookSlot(station);
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="flash" size={18} color="#FFFFFF" />
              <Text style={styles.footerBookText}>
                {isActive
                  ? `Book Slot at ${station.city} Hub`
                  : 'Station Currently Unavailable'}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

      {/* Fullscreen Photo Preview Modal */}
      {previewPhoto && (
        <Pressable
          style={styles.lightboxBackdrop}
          onPress={() => setPreviewPhoto(null)}
        >
          <Image
            source={previewPhoto}
            style={styles.lightboxImage}
            resizeMode="contain"
          />
          <TouchableOpacity
            style={styles.lightboxClose}
            onPress={() => setPreviewPhoto(null)}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 30,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 8,
  },
  pinnedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },
  scrollBody: {
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  stationTitle: {
    flex: 1,
    fontSize: 21,
    fontWeight: '800',
    color: PALETTE.text,
    letterSpacing: -0.4,
  },
  iconActions: {
    flexDirection: 'row',
    gap: 6,
  },
  circleIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  ratingNum: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.text,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 2,
  },
  ratingCount: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
  },
  categoryText: {
    fontSize: 13,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  hoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  openText: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.primary,
  },
  distanceInline: {
    fontSize: 13,
    color: PALETTE.textMuted,
    fontWeight: '500',
  },

  actionPillsRow: {
    gap: 8,
    paddingVertical: 14,
  },
  primaryActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 999,
    backgroundColor: PALETTE.primary,
  },
  primaryActionText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 999,
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },

  galleryRow: {
    gap: 10,
    paddingBottom: 14,
  },
  galleryCard: {
    width: 245,
    height: 200,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.border,
    position: 'relative',
  },
  galleryImage: {
    width: '100%',
    height: '100%',
  },
  galleryBadge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  galleryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.border,
    marginBottom: 14,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: PALETTE.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.textMuted,
  },
  tabTextActive: {
    color: PALETTE.primaryDark,
  },

  tabSection: {
    gap: 12,
  },
  knowBeforeCard: {
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 16,
    padding: 14,
  },
  knowBeforeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  knowBeforeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: PALETTE.text,
  },
  liveTag: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 6,
  },
  liveTagText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: PALETTE.primaryDark,
  },
  knowBeforeDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: PALETTE.textSecondary,
  },

  infoListCard: {
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: PALETTE.border,
    paddingHorizontal: 14,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: PALETTE.text,
  },
  infoDivider: {
    height: 1,
    backgroundColor: PALETTE.divider,
  },

  baysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  bayMiniCard: {
    width: '48%',
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  bayMiniTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  bayNum: {
    fontSize: 12.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  bayStatusChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  bayStatusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  baySoc: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.text,
  },
  bayUid: {
    fontSize: 11,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  emptyTabText: {
    textAlign: 'center',
    color: PALETTE.textMuted,
    fontSize: 13,
    paddingVertical: 20,
  },

  reviewCard: {
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: PALETTE.border,
    gap: 4,
  },
  reviewHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewAuthor: {
    fontSize: 13.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  reviewTime: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
  },
  reviewText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },

  stickyFooter: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 22,
    borderTopWidth: 1,
    borderTopColor: PALETTE.border,
    backgroundColor: PALETTE.surface,
  },
  footerBookBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: PALETTE.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  footerBookText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  lightboxBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 120,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    width: '94%',
    height: '75%',
  },
  lightboxClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
