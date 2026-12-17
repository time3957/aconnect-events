const { db } = require('../db/database');
const { projectReleaseForViewer } = require('../models/schemas');

const { matchesFestival, festivalFilter } = require('./eventContextService');

const RECENT_RELEASE_WINDOW_MS = 15 * 60 * 1000;
const NEARBY_RELEASE_WINDOW_MS = 5 * 60 * 1000;

/**
 * New First + Fair Rotation Service (Section 5.4)
 * - Balances Krathong & Lantern items in the combined scene
 * - Reserves about 60% for the last 15 minutes and 40% for older releases
 * - Rotates fairly inside both age buckets and nearby submission cohorts
 * - Guarantees Owner's newly released item (or requested `focusReleaseId`) is immediately included with priority
 * - Never mutates database records or inflates release statistics (AC16)
 */
class RotationService {
  constructor() {
    this.guestRotationMemory = new Map(); // guest and age bucket -> rotation cursor
  }

  /**
   * Computes real-time festival statistics directly from persisted database records.
   */
  async getFestivalStats(festivalId, isAdmin = false) {
    if (!festivalId) throw new Error('Missing festival context');
    const allReleases = await db.findAll(
      'releases',
      (r) => matchesFestival(r, festivalId) && r.moderationStatus !== 'DELETED',
      festivalFilter(festivalId)
    );
    let krathongCount = 0;
    let lanternCount = 0;
    let totalHearts = 0;
    let pendingModerationCount = 0;
    const visibleIds = new Set();

    for (const r of allReleases) {
      if (!isAdmin && (r.visibility === 'PRIVATE' || r.moderationStatus !== 'APPROVED')) continue;
      visibleIds.add(r.id);
      if (r.moderationStatus !== 'HIDDEN') {
        if (r.type === 'KRATHONG') krathongCount++;
        else if (r.type === 'LANTERN') lanternCount++;
        totalHearts += r.heartCount || 0;
      }
      if (
        r.moderationStatus === 'PENDING' ||
        (r.avatarAssetId && r.avatarConsent && r.avatarModerationStatus === 'PENDING')
      ) {
        pendingModerationCount++;
      }
    }

    const openReportsCount = (await db.findAll(
      'reports',
      (rep) => matchesFestival(rep, festivalId) && rep.status === 'OPEN' && (isAdmin || visibleIds.has(rep.releaseId)),
      festivalFilter(festivalId)
    )).length;

    return {
      krathongCount,
      lanternCount,
      totalReleases: krathongCount + lanternCount,
      totalHearts,
      pendingModerationCount,
      openReportsCount,
    };
  }

  /**
   * Selects a balanced batch of releases for the Live Festival scene.
   * @param {Object} params
   * @param {string} params.festivalId
   * @param {string} params.viewerGuestId
   * @param {string} [params.deviceType] 'desktop' | 'mobile'
   * @param {number} [params.limit]
   * @param {string} [params.focusReleaseId] Optional specific release ID of owner to force-include
   * @param {string[]} [params.excludeIds] Optional IDs currently on screen to avoid immediate duplicate repeat
   */
  async getLiveBatch({
    festivalId,
    viewerGuestId,
    deviceType = 'desktop',
    limit = null,
    focusReleaseId = null,
    excludeIds = [],
  }) {
    const festival = festivalId && await db.findById('festivals', festivalId);
    if (!festival) throw new Error('Festival not found');
    const rotationKey = JSON.stringify([festivalId, viewerGuestId]);
    const settings = (festival && festival.settings) || {};
    const autoApproveAvatar = Boolean(settings.autoApproveAvatar);

    const defaultMax =
      deviceType === 'mobile'
        ? settings.maxSceneObjectsMobile || 16
        : settings.maxSceneObjectsDesktop || 32;
    const maxItems = Math.max(4, Math.min(60, Number(limit) || defaultMax));

    const nowMs = Date.now();
    const priorityWindowMs = Math.max(90, Number(settings.myReleasePrioritySec) || 90) * 1000;
    const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : []);

    // Eligible pool:
    // 1. Viewer's own non-deleted releases (even if PRIVATE or PENDING moderation)
    // 2. Other participants' releases that are APPROVED and NOT PRIVATE
    const eligible = await db.findAll('releases', (r) => {
      if (!matchesFestival(r, festivalId)) return false;
      if (r.moderationStatus === 'DELETED' || r.moderationStatus === 'HIDDEN') return false;
      if (viewerGuestId && r.guestId === viewerGuestId) {
        return true;
      }
      if (r.visibility === 'PRIVATE') return false;
      return r.moderationStatus === 'APPROVED';
    }, festivalFilter(festivalId));

    // Sort newest first
    eligible.sort((a, b) => (b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0));

    const selectedMap = new Map();

    // Step 1: My Release Priority (Critical Requirement 5.3 - AC04 & AC05)
    for (const r of eligible) {
      if (viewerGuestId && r.guestId === viewerGuestId) {
        const ageMs = nowMs - new Date(r.createdAt).getTime();
        if (r.id === focusReleaseId || ageMs <= priorityWindowMs) {
          selectedMap.set(r.id, { release: r, priorityReason: 'MY_RELEASE_PRIORITY' });
        }
      }
    }

    const remainingSlots = Math.max(0, maxItems - selectedMap.size);
    if (remainingSlots > 0 && eligible.length > selectedMap.size) {
      const ownerCounts = {
        KRATHONG: [...selectedMap.values()].filter((x) => x.release.type === 'KRATHONG').length,
        LANTERN: [...selectedMap.values()].filter((x) => x.release.type === 'LANTERN').length,
      };
      const typeSlots = this._allocateTypeSlots(maxItems, remainingSlots, ownerCounts);
      const recentSlots = Math.round(remainingSlots * 0.6);
      const recentSlotsByType = this._allocateRecentSlots(typeSlots.KRATHONG, typeSlots.LANTERN, recentSlots);
      const recentCutoffMs = nowMs - RECENT_RELEASE_WINDOW_MS;

      // Keep nearby public releases beside a guest's recent release within the recent share.
      const ownRecent = eligible
        .filter((r) => r.guestId === viewerGuestId && Date.parse(r.createdAt) >= recentCutoffMs)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      if (ownRecent && recentSlots > 0) {
        const ownCreatedAt = Date.parse(ownRecent.createdAt);
        let nearbySelected = 0;
        for (const type of ['KRATHONG', 'LANTERN']) {
          if (nearbySelected >= Math.min(2, recentSlots)) break;
          if (recentSlotsByType[type] <= 0 || typeSlots[type] <= 0) continue;
          const nearbyPool = eligible.filter((r) =>
            r.type === type &&
            r.guestId !== viewerGuestId &&
            !selectedMap.has(r.id) &&
            Date.parse(r.createdAt) >= recentCutoffMs &&
            Math.abs(Date.parse(r.createdAt) - ownCreatedAt) <= NEARBY_RELEASE_WINDOW_MS
          );
          const nearby = this._rotatePool(nearbyPool, 1, rotationKey, `nearby:${type}`, excludeSet);
          if (!nearby.length) continue;
          selectedMap.set(nearby[0].release.id, nearby[0]);
          recentSlotsByType[type] -= 1;
          typeSlots[type] -= 1;
          nearbySelected += 1;
        }
      }

      const selectedRecentIds = new Set(
        [...selectedMap.values()]
          .filter((x) => x.priorityReason === 'NEW_FIRST')
          .map((x) => x.release.id)
      );
      for (const type of ['KRATHONG', 'LANTERN']) {
        const pool = eligible.filter((r) => r.type === type && !selectedMap.has(r.id));
        const recentPool = pool.filter((r) => Date.parse(r.createdAt) >= recentCutoffMs);
        const olderPool = pool.filter((r) => Date.parse(r.createdAt) < recentCutoffMs);
        const picks = this._selectAgeBuckets(
          recentPool,
          olderPool,
          typeSlots[type],
          recentSlotsByType[type],
          rotationKey,
          type,
          excludeSet
        );
        for (const item of picks) {
          selectedMap.set(item.release.id, item);
          if (item.priorityReason === 'NEW_FIRST') selectedRecentIds.add(item.release.id);
        }
      }

      // Fill an under-supplied activity type from whichever age bucket still has eligible items.
      if (selectedMap.size < maxItems) {
        const backfillCount = maxItems - selectedMap.size;
        const remainingPool = eligible.filter((r) => !selectedMap.has(r.id));
        const recentPool = remainingPool.filter((r) => Date.parse(r.createdAt) >= recentCutoffMs);
        const olderPool = remainingPool.filter((r) => Date.parse(r.createdAt) < recentCutoffMs);
        const remainingRecentQuota = Math.max(0, recentSlots - selectedRecentIds.size);
        const backfilled = this._selectAgeBuckets(
          recentPool,
          olderPool,
          backfillCount,
          remainingRecentQuota,
          rotationKey,
          'MIXED',
          excludeSet
        );
        for (const item of backfilled) selectedMap.set(item.release.id, item);
      }
    }

    const items = [];
    for (const { release, priorityReason } of selectedMap.values()) {
      const hasLiked = viewerGuestId ? await db.hasReaction(release.id, viewerGuestId, festivalId) : false;
      const projected = projectReleaseForViewer(
        release,
        viewerGuestId,
        false,
        hasLiked,
        autoApproveAvatar
      );
      if (projected) {
        items.push({
          ...projected,
          priorityReason,
          animationDurationSec: settings.animationDurationSec || 90,
          myReleasePrioritySec: Math.max(90, Number(settings.myReleasePrioritySec) || 90),
        });
      }
    }

    return {
      items,
      meta: {
        totalEligiblePool: eligible.length,
        returnedCount: items.length,
        maxSceneObjects: maxItems,
        animationDurationSec: settings.animationDurationSec || 90,
        myReleasePrioritySec: Math.max(90, Number(settings.myReleasePrioritySec) || 90),
      },
    };
  }

  _allocateTypeSlots(maxItems, remainingSlots, selectedByType) {
    const targets = { KRATHONG: Math.ceil(maxItems / 2), LANTERN: Math.floor(maxItems / 2) };
    const slots = {
      KRATHONG: Math.min(remainingSlots, Math.max(0, targets.KRATHONG - selectedByType.KRATHONG)),
      LANTERN: Math.min(remainingSlots, Math.max(0, targets.LANTERN - selectedByType.LANTERN)),
    };
    while (slots.KRATHONG + slots.LANTERN < remainingSlots) {
      const currentK = selectedByType.KRATHONG + slots.KRATHONG;
      const currentL = selectedByType.LANTERN + slots.LANTERN;
      slots[currentK <= currentL ? 'KRATHONG' : 'LANTERN'] += 1;
    }
    return slots;
  }

  _allocateRecentSlots(krathongSlots, lanternSlots, totalRecentSlots) {
    const exact = { KRATHONG: krathongSlots * 0.6, LANTERN: lanternSlots * 0.6 };
    const allocated = { KRATHONG: Math.floor(exact.KRATHONG), LANTERN: Math.floor(exact.LANTERN) };
    let remaining = Math.min(totalRecentSlots, krathongSlots + lanternSlots) - allocated.KRATHONG - allocated.LANTERN;
    const typeOrder = ['KRATHONG', 'LANTERN'].sort((a, b) => (exact[b] % 1) - (exact[a] % 1));
    for (const type of typeOrder) {
      if (remaining <= 0) break;
      const capacity = type === 'KRATHONG' ? krathongSlots : lanternSlots;
      if (allocated[type] < capacity) {
        allocated[type] += 1;
        remaining -= 1;
      }
    }
    return allocated;
  }

  _selectAgeBuckets(recentPool, olderPool, quota, recentQuota, viewerGuestId, bucketKey, excludeSet) {
    if (quota <= 0) return [];
    const recentTarget = Math.min(quota, Math.max(0, recentQuota));
    const recent = this._rotatePool(recentPool, recentTarget, viewerGuestId, `${bucketKey}:recent`, excludeSet);
    const selectedIds = new Set(recent.map((item) => item.release.id));
    const older = this._rotatePool(
      olderPool,
      quota - recent.length,
      viewerGuestId,
      `${bucketKey}:older`,
      new Set([...excludeSet, ...selectedIds])
    );
    for (const item of older) selectedIds.add(item.release.id);
    const remainder = quota - recent.length - older.length;
    if (remainder <= 0) return [...recent, ...older];

    const extraRecent = this._rotatePool(
      recentPool.filter((r) => !selectedIds.has(r.id)),
      remainder,
      viewerGuestId,
      `${bucketKey}:recent`,
      new Set([...excludeSet, ...selectedIds])
    );
    for (const item of extraRecent) selectedIds.add(item.release.id);
    const extraOlder = this._rotatePool(
      olderPool.filter((r) => !selectedIds.has(r.id)),
      remainder - extraRecent.length,
      viewerGuestId,
      `${bucketKey}:older`,
      new Set([...excludeSet, ...selectedIds])
    );
    return [...recent, ...older, ...extraRecent, ...extraOlder];
  }

  _rotatePool(pool, quota, viewerGuestId, bucketKey, excludeSet) {
    if (quota <= 0 || pool.length === 0) return [];
    const nonExcluded = pool.filter((r) => !excludeSet.has(r.id));
    const workingPool = nonExcluded.length >= quota ? nonExcluded : pool;
    const count = Math.min(quota, workingPool.length);
    const priorityReason = bucketKey.includes(':older') ? 'FAIR_ROTATION' : 'NEW_FIRST';
    if (count === workingPool.length) return workingPool.map((release) => ({ release, priorityReason }));

    const memKey = `${viewerGuestId || 'anon'}:${bucketKey}`;
    const cursor = this.guestRotationMemory.get(memKey) || 0;
    const selected = [];
    for (let i = 0; i < count; i++) {
      selected.push({ release: workingPool[(cursor + i) % workingPool.length], priorityReason });
    }
    this.guestRotationMemory.set(memKey, (cursor + count) % workingPool.length);
    return selected;
  }
}

const rotationService = new RotationService();

module.exports = { rotationService, RotationService };
