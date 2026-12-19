package com.smartpantry.dto;

import java.math.BigDecimal;
import java.util.List;

public class AnalyticsDtos {

    public record DashboardSummaryDto(
            long totalPantryItems,
            long expiringSoonCount,
            long expiredCount,
            BigDecimal monthlyGrocerySpendInr,
            BigDecimal monthlyWasteKg,
            BigDecimal moneySavedInr,
            BigDecimal moneyWastedInr,
            int sustainabilityScore,
            long unreadNotifications
    ) {}

    public record DashboardResponse(
            DashboardSummaryDto summary,
            List<PantryItemDtos.PantryItemResponse> expiringItems,
            List<String> insights
    ) {}

    public record WasteTrendPoint(
            String month,
            BigDecimal consumedKg,
            BigDecimal wastedKg,
            BigDecimal spendInr,
            BigDecimal wastedInr
    ) {}

    public record TopWastedItem(String itemName, BigDecimal wastedKg, BigDecimal wastedInr) {}

    public record WasteTrendsResponse(List<WasteTrendPoint> trends, List<TopWastedItem> topWasted) {}

    public record CategoryDistributionPoint(String category, long count, BigDecimal valueInr) {}

    public record AchievementBadgeDto(
            Long id,
            String code,
            String title,
            String description,
            String iconKey,
            String category,
            BigDecimal threshold,
            BigDecimal current,
            String unit,
            int progressPct,
            boolean unlocked
    ) {}

    public record AchievementsResponse(
            int sustainabilityScore,
            BigDecimal wasteRatePct,
            long unlockedCount,
            long totalBadges,
            List<AchievementBadgeDto> badges
    ) {}

    public record NotificationDto(
            Long id,
            String title,
            String message,
            String severity,
            boolean isRead,
            String createdAt
    ) {}
}
