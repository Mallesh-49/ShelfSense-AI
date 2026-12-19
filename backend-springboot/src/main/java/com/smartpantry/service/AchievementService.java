package com.smartpantry.service;

import com.smartpantry.dto.AnalyticsDtos.*;
import com.smartpantry.entity.*;
import com.smartpantry.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

@Service
public class AchievementService {

    private final AchievementRepository achievementRepo;
    private final UserAchievementRepository userAchievementRepo;
    private final PantryItemRepository pantryRepo;
    private final ConsumptionRecordRepository consumptionRepo;
    private final RecipeRepository recipeRepo;
    private final ShoppingListItemRepository shoppingItemRepo;
    private final ShoppingListRepository shoppingListRepo;

    public AchievementService(
            AchievementRepository achievementRepo,
            UserAchievementRepository userAchievementRepo,
            PantryItemRepository pantryRepo,
            ConsumptionRecordRepository consumptionRepo,
            RecipeRepository recipeRepo,
            ShoppingListItemRepository shoppingItemRepo,
            ShoppingListRepository shoppingListRepo) {
        this.achievementRepo = achievementRepo;
        this.userAchievementRepo = userAchievementRepo;
        this.pantryRepo = pantryRepo;
        this.consumptionRepo = consumptionRepo;
        this.recipeRepo = recipeRepo;
        this.shoppingItemRepo = shoppingItemRepo;
        this.shoppingListRepo = shoppingListRepo;
    }

    @Transactional
    public AchievementsResponse evaluateAndGet(User user) {
        List<Achievement> catalog = achievementRepo.findAll();
        List<PantryItem> items = pantryRepo.findByUserIdOrderByExpirationDateAsc(user.getId());
        List<ConsumptionRecord> records = consumptionRepo.findByUserIdOrderByRecordDateDescIdDesc(user.getId());
        List<Recipe> userRecipes = recipeRepo.findByUserIdOrderByCreatedAtDesc(user.getId());

        long purchasedCount = shoppingListRepo.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .flatMap(l -> shoppingItemRepo.findByShoppingListIdAndUserIdOrderByPurchasedAscIdDesc(l.getId(), user.getId()).stream())
                .filter(ShoppingListItem::isPurchased).count();

        long consumedCount = records.stream().filter(r -> r.getRecordType() == RecordType.CONSUMED).count();
        BigDecimal consumedKg = records.stream().filter(r -> r.getRecordType() == RecordType.CONSUMED)
                .map(ConsumptionRecord::getWeightKgEquivalent).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal wastedKg = records.stream().filter(r -> r.getRecordType() == RecordType.WASTED)
                .map(ConsumptionRecord::getWeightKgEquivalent).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalKg = consumedKg.add(wastedKg);
        BigDecimal wasteRate = totalKg.compareTo(BigDecimal.ZERO) > 0
                ? wastedKg.multiply(BigDecimal.valueOf(100)).divide(totalKg, 1, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal moneySaved = records.stream().filter(r -> r.getRecordType() == RecordType.CONSUMED)
                .map(ConsumptionRecord::getEstimatedValueInr).reduce(BigDecimal.ZERO, BigDecimal::add);

        LocalDate sevenDaysAgo = LocalDate.now().minusDays(7);
        long recentWasted = records.stream().filter(r -> r.getRecordType() == RecordType.WASTED && !r.getRecordDate().isBefore(sevenDaysAgo)).count();
        long recentConsumed = records.stream().filter(r -> r.getRecordType() == RecordType.CONSUMED && !r.getRecordDate().isBefore(sevenDaysAgo)).count();
        boolean zeroWasteWeek = recentConsumed > 0 && recentWasted == 0;

        Set<Long> unlockedIds = new HashSet<>();
        userAchievementRepo.findByUserId(user.getId()).forEach(ua -> unlockedIds.add(ua.getAchievement().getId()));

        List<AchievementBadgeDto> badges = new ArrayList<>();
        for (Achievement a : catalog) {
            BigDecimal current = BigDecimal.ZERO;
            boolean met = false;
            switch (a.getCode()) {
                case "waste_warrior" -> { current = BigDecimal.valueOf(consumedCount); met = consumedCount >= 5 && wasteRate.doubleValue() < 15.0; }
                case "smart_shopper" -> { current = BigDecimal.valueOf(purchasedCount); met = purchasedCount >= 3; }
                case "zero_waste_week" -> { current = BigDecimal.valueOf(zeroWasteWeek ? 7 : Math.max(0, 7 - recentWasted * 2)); met = zeroWasteWeek; }
                case "expiry_hero" -> { current = moneySaved; met = moneySaved.compareTo(new BigDecimal("500")) >= 0; }
                case "pantry_organizer" -> { current = BigDecimal.valueOf(items.size()); met = items.size() >= 10; }
                case "indian_chef" -> { current = BigDecimal.valueOf(userRecipes.size()); met = userRecipes.size() >= 2; }
                default -> {}
            }
            if (met && !unlockedIds.contains(a.getId())) {
                UserAchievement ua = new UserAchievement();
                ua.setUser(user);
                ua.setAchievement(a);
                userAchievementRepo.save(ua);
                unlockedIds.add(a.getId());
            }
            int pct = a.getThreshold().compareTo(BigDecimal.ZERO) > 0
                    ? Math.min(100, current.multiply(BigDecimal.valueOf(100)).divide(a.getThreshold(), 0, RoundingMode.HALF_UP).intValue())
                    : 0;
            badges.add(new AchievementBadgeDto(
                    a.getId(), a.getCode(), a.getTitle(), a.getDescription(), a.getIconKey(),
                    a.getCategory(), a.getThreshold(), current, a.getUnit(), pct, unlockedIds.contains(a.getId())
            ));
        }

        int efficiency = totalKg.compareTo(BigDecimal.ZERO) > 0
                ? Math.max(0, (int) Math.round((1.0 - wasteRate.doubleValue() / 100.0) * 60)) : 35;
        int score = Math.min(100, efficiency + Math.min(20, items.size() * 2) + Math.min(20, unlockedIds.size() * 4));
        return new AchievementsResponse(score, wasteRate, unlockedIds.size(), catalog.size(), badges);
    }
}
