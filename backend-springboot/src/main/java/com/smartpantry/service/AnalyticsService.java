package com.smartpantry.service;

import com.smartpantry.dto.AnalyticsDtos.*;
import com.smartpantry.dto.PantryItemDtos.PantryItemResponse;
import com.smartpantry.entity.ConsumptionRecord;
import com.smartpantry.entity.PantryItem;
import com.smartpantry.entity.RecordType;
import com.smartpantry.entity.User;
import com.smartpantry.mapper.PantryMapper;
import com.smartpantry.repository.ConsumptionRecordRepository;
import com.smartpantry.repository.PantryItemRepository;
import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class AnalyticsService {

    private final PantryItemRepository pantryRepo;
    private final ConsumptionRecordRepository consumptionRepo;
    private final NotificationService notificationService;
    private final AchievementService achievementService;
    private final PantryMapper mapper;

    public AnalyticsService(
            PantryItemRepository pantryRepo,
            ConsumptionRecordRepository consumptionRepo,
            NotificationService notificationService,
            AchievementService achievementService,
            PantryMapper mapper) {
        this.pantryRepo = pantryRepo;
        this.consumptionRepo = consumptionRepo;
        this.notificationService = notificationService;
        this.achievementService = achievementService;
        this.mapper = mapper;
    }

    public DashboardResponse dashboard(User user) {
        notificationService.syncExpirationAlerts(user);
        List<PantryItemResponse> items = pantryRepo.findByUserIdOrderByExpirationDateAsc(user.getId())
                .stream().map(mapper::toResponse).toList();
        List<PantryItemResponse> expiring = items.stream()
                .filter(i -> i.status().equals("urgent") || i.status().equals("expiring_soon")).toList();
        long expiredCount = items.stream().filter(i -> i.status().equals("expired")).count();

        YearMonth currentMonth = YearMonth.now();
        List<ConsumptionRecord> records = consumptionRepo.findByUserIdOrderByRecordDateDescIdDesc(user.getId());
        BigDecimal monthlySpend = items.stream()
                .filter(i -> YearMonth.from(i.purchaseDate()).equals(currentMonth))
                .map(PantryItemResponse::purchasePriceInr).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal monthlyWasteKg = records.stream()
                .filter(r -> r.getRecordType() == RecordType.WASTED && YearMonth.from(r.getRecordDate()).equals(currentMonth))
                .map(ConsumptionRecord::getWeightKgEquivalent).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal savedInr = records.stream().filter(r -> r.getRecordType() == RecordType.CONSUMED)
                .map(ConsumptionRecord::getEstimatedValueInr).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal wastedInr = records.stream().filter(r -> r.getRecordType() == RecordType.WASTED)
                .map(ConsumptionRecord::getEstimatedValueInr).reduce(BigDecimal.ZERO, BigDecimal::add);

        int score = achievementService.evaluateAndGet(user).sustainabilityScore();
        long unread = notificationService.listForUser(user.getId()).stream().filter(n -> !n.isRead()).count();

        List<String> insights = new ArrayList<>();
        if (!expiring.isEmpty()) {
            insights.add("Use " + expiring.get(0).name() + " soon to prevent unnecessary food waste.");
        }
        if (monthlyWasteKg.compareTo(BigDecimal.ZERO) > 0) {
            insights.add("You logged " + monthlyWasteKg + " kg of food waste this month.");
        }
        if (savedInr.compareTo(BigDecimal.ZERO) > 0) {
            insights.add("You have turned Rs. " + savedInr.intValue() + " of tracked groceries into home-cooked meals.");
        }

        return new DashboardResponse(
                new DashboardSummaryDto(items.size(), expiring.size(), expiredCount, monthlySpend,
                        monthlyWasteKg, savedInr, wastedInr, score, unread),
                expiring.stream().limit(5).toList(),
                insights
        );
    }

    public WasteTrendsResponse wasteTrends(User user) {
        List<ConsumptionRecord> records = consumptionRepo.findByUserIdOrderByRecordDateDescIdDesc(user.getId());
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("MMM yy");
        Map<YearMonth, BigDecimal[]> buckets = new LinkedHashMap<>();
        YearMonth now = YearMonth.now();
        for (int i = 3; i >= 0; i--) {
            buckets.put(now.minusMonths(i), new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
        }

        Map<String, BigDecimal[]> topMap = new HashMap<>();
        for (ConsumptionRecord r : records) {
            YearMonth ym = YearMonth.from(r.getRecordDate());
            BigDecimal[] arr = buckets.get(ym);
            if (arr != null) {
                if (r.getRecordType() == RecordType.CONSUMED) {
                    arr[0] = arr[0].add(r.getWeightKgEquivalent());
                    arr[2] = arr[2].add(r.getEstimatedValueInr());
                } else {
                    arr[1] = arr[1].add(r.getWeightKgEquivalent());
                    arr[2] = arr[2].add(r.getEstimatedValueInr());
                    arr[3] = arr[3].add(r.getEstimatedValueInr());
                }
            }
            if (r.getRecordType() == RecordType.WASTED) {
                BigDecimal[] w = topMap.computeIfAbsent(r.getItemName(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
                w[0] = w[0].add(r.getWeightKgEquivalent());
                w[1] = w[1].add(r.getEstimatedValueInr());
            }
        }

        List<WasteTrendPoint> trends = buckets.entrySet().stream()
                .map(e -> new WasteTrendPoint(e.getKey().format(fmt), e.getValue()[0], e.getValue()[1], e.getValue()[2], e.getValue()[3]))
                .toList();
        List<TopWastedItem> top = topMap.entrySet().stream()
                .map(e -> new TopWastedItem(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .sorted((a, b) -> b.wastedKg().compareTo(a.wastedKg())).limit(5).toList();
        return new WasteTrendsResponse(trends, top);
    }

    public List<CategoryDistributionPoint> categoryDistribution(User user) {
        List<PantryItem> items = pantryRepo.findByUserIdOrderByExpirationDateAsc(user.getId());
        Map<String, long[]> counts = new LinkedHashMap<>();
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        for (PantryItem item : items) {
            counts.computeIfAbsent(item.getCategory(), k -> new long[1])[0]++;
            values.merge(item.getCategory(), item.getPurchasePriceInr(), BigDecimal::add);
        }
        return counts.entrySet().stream()
                .map(e -> new CategoryDistributionPoint(e.getKey(), e.getValue()[0], values.getOrDefault(e.getKey(), BigDecimal.ZERO)))
                .sorted((a, b) -> Long.compare(b.count(), a.count())).toList();
    }
}
