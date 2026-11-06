/**
 * BaaS Customer Mobile — Stations Tab
 * Station discovery, live availability, slot breakdown, and station detail inspection.
 * Modern Organic EV design (AMOLED Pure Black & Clean Light Mode).
 */
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  TextInput,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';

import { useTheme } from '../../src/context/ThemeContext';
import { stationApi } from '../../src/services/api';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { Button } from '../../src/components/Button';
import { Station, StationAvailability } from '../../src/types/api';
import { spacing, borderRadius } from '../../src/constants/theme';

export default function StationsScreen() {
  const { colors } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);

  // Fetch all stations
  const {
    data: stations = [],
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['stationsList'],
    queryFn: () => stationApi.listStations(),
    staleTime: 20000,
  });

  // Fetch station slot details when a station is tapped
  const {
    data: stationDetail,
    isLoading: detailLoading,
  } = useQuery({
    queryKey: ['stationAvailability', activeStationId],
    queryFn: () => (activeStationId ? stationApi.getStationAvailability(activeStationId) : null),
    enabled: !!activeStationId,
  });

  // Extract unique cities
  const cities = useMemo(() => {
    const set = new Set<string>();
    stations.forEach((s) => s.city && set.add(s.city));
    return ['All', ...Array.from(set)];
  }, [stations]);

  // Filter stations
  const filteredStations = useMemo(() => {
    return stations.filter((s) => {
      const matchCity = selectedCity === 'All' || s.city.toLowerCase() === selectedCity.toLowerCase();
      const matchSearch =
        !searchQuery.trim() ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.city.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCity && matchSearch;
    });
  }, [stations, selectedCity, searchQuery]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Top Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Swap Stations</Text>
        <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
          Discover verified battery swap hubs with real-time stock
        </Text>
      </View>

      {/* Search Input */}
      <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
        <TextInput
          placeholder="Search by hub name, area or city..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.searchInput, { color: colors.text }]}
          autoCapitalize="none"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} activeOpacity={0.7}>
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* City Filter Pills */}
      <View style={styles.cityScrollContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityPillsList}>
          {cities.map((city) => {
            const isSelected = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                onPress={() => setSelectedCity(city)}
                style={[
                  styles.cityPill,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.cityPillText,
                    {
                      color: isSelected ? colors.primaryForeground : colors.textSecondary,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {city}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Main List */}
      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {isLoading ? (
          <View>
            <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 12 }} />
            <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 12 }} />
            <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} />
          </View>
        ) : filteredStations.length > 0 ? (
          filteredStations.map((station) => (
            <TouchableOpacity
              key={station.id}
              style={[styles.stationCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => setActiveStationId(station.id)}
              activeOpacity={0.8}
            >
              <View style={styles.stationTop}>
                <View style={styles.stationTitleArea}>
                  <Text style={[styles.stationName, { color: colors.text }]}>{station.name}</Text>
                  <Text style={[styles.stationAddress, { color: colors.textSecondary }]}>
                    <Ionicons name="location-sharp" size={12} color={colors.primary} /> {station.address}, {station.city}
                  </Text>
                </View>
                <StatusBadge status={station.status} size="sm" />
              </View>

              {/* Supported Batteries */}
              {station.supported_battery_types && station.supported_battery_types.length > 0 && (
                <View style={styles.typesRow}>
                  {station.supported_battery_types.map((type) => (
                    <View key={type} style={[styles.typeChip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                      <Text style={[styles.typeChipText, { color: colors.textMuted }]}>{type}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Metrics Row */}
              <View style={[styles.stationMetricsRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <View style={styles.stationMetric}>
                  <Text style={[styles.metricNumber, { color: colors.primary }]}>
                    {station.available_batteries}
                  </Text>
                  <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Ready to Swap</Text>
                </View>

                <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

                <View style={styles.stationMetric}>
                  <Text style={[styles.metricNumber, { color: colors.text }]}>
                    {station.charging_batteries}
                  </Text>
                  <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Charging</Text>
                </View>

                <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

                <View style={styles.stationMetric}>
                  <Text style={[styles.metricNumber, { color: colors.text }]}>
                    {station.total_slots}
                  </Text>
                  <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Total Slots</Text>
                </View>
              </View>

              {/* Action hint */}
              <View style={styles.cardFooter}>
                <Text style={[styles.footerHint, { color: colors.textMuted }]}>
                  Tap to view live rack slot occupancy
                </Text>
                <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <View style={[styles.emptyContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Ionicons name="compass-outline" size={36} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Stations Found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Try adjusting your search query or city filter.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Station Rack Slot Breakdown Modal */}
      <Modal
        visible={!!activeStationId}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setActiveStationId(null)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          {/* Sheet Header */}
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {stationDetail?.station_name || 'Station Slot Live Matrix'}
              </Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                {stationDetail?.total_slots ?? 0} Automated Swap Slots
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setActiveStationId(null)}
              style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {detailLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Polling rack slots...
              </Text>
            </View>
          ) : stationDetail ? (
            <ScrollView contentContainerStyle={styles.modalScroll}>
              {/* Summary Banner */}
              <View style={[styles.summaryBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.primary }]}>
                    {stationDetail.available_batteries}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Available</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.info }]}>
                    {stationDetail.charging_batteries}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Charging</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.warning }]}>
                    {stationDetail.reserved_slots}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Reserved</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.textMuted }]}>
                    {stationDetail.empty_slots}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Empty</Text>
                </View>
              </View>

              {/* Slot Grid */}
              <Text style={[styles.slotSectionTitle, { color: colors.textSecondary }]}>
                RACK SLOTS STATUS
              </Text>

              <View style={styles.slotGrid}>
                {stationDetail.slots.map((slot) => {
                  let slotColor = colors.textMuted;
                  let slotBg = colors.surface;
                  if (slot.status === 'AVAILABLE') {
                    slotColor = colors.primary;
                    slotBg = colors.primarySubtle;
                  } else if (slot.status === 'CHARGING') {
                    slotColor = colors.info;
                    slotBg = colors.infoSubtle;
                  } else if (slot.status === 'RESERVED') {
                    slotColor = colors.warning;
                    slotBg = colors.warningSubtle;
                  } else if (slot.status === 'FAULT') {
                    slotColor = colors.danger;
                    slotBg = colors.dangerSubtle;
                  }

                  return (
                    <View
                      key={slot.id}
                      style={[
                        styles.slotCard,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.slotHeader}>
                        <Text style={[styles.slotNumber, { color: colors.text }]}>Slot #{slot.slot_number}</Text>
                        <View style={[styles.slotDot, { backgroundColor: slotColor }]} />
                      </View>

                      <View style={[styles.slotStatusPill, { backgroundColor: slotBg }]}>
                        <Text style={[styles.slotStatusText, { color: slotColor }]}>
                          {slot.status}
                        </Text>
                      </View>

                      {slot.battery_soc !== null && slot.battery_soc !== undefined ? (
                        <View style={styles.slotSocRow}>
                          <Ionicons name="flash" size={12} color={slotColor} />
                          <Text style={[styles.slotSocText, { color: colors.text }]}>
                            {slot.battery_soc.toFixed(0)}% SOC
                          </Text>
                        </View>
                      ) : (
                        <Text style={[styles.slotEmptyText, { color: colors.textMuted }]}>No Battery</Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    height: 44,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    marginLeft: spacing.sm,
    height: '100%',
  },
  cityScrollContainer: {
    marginBottom: spacing.sm,
  },
  cityPillsList: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  cityPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  cityPillText: {
    fontSize: 12,
  },
  listContent: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxxl + 20,
  },
  stationCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  stationTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  stationTitleArea: {
    flex: 1,
    marginRight: spacing.sm,
  },
  stationName: {
    fontSize: 16,
    fontWeight: '700',
  },
  stationAddress: {
    fontSize: 12,
    marginTop: 3,
  },
  typesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: spacing.sm,
  },
  typeChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
  },
  typeChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  stationMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  stationMetric: {
    flex: 1,
    alignItems: 'center',
  },
  metricNumber: {
    fontSize: 18,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 20,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
  },
  footerHint: {
    fontSize: 11,
    fontWeight: '500',
  },
  emptyContainer: {
    borderRadius: borderRadius.lg,
    padding: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginVertical: spacing.lg,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: spacing.sm,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  // Modal
  modalCanvas: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  loadingText: {
    fontSize: 13,
    marginTop: spacing.md,
  },
  modalScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  summaryBanner: {
    flexDirection: 'row',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.lg,
  },
  bannerCol: {
    flex: 1,
    alignItems: 'center',
  },
  bannerNum: {
    fontSize: 20,
    fontWeight: '800',
  },
  bannerLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  slotSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  slotCard: {
    width: '48%',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
  },
  slotHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  slotNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  slotDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  slotStatusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  slotStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  slotSocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  slotSocText: {
    fontSize: 12,
    fontWeight: '600',
  },
  slotEmptyText: {
    fontSize: 11,
  },
});
