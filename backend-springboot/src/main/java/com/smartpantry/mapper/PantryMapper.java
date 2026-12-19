package com.smartpantry.mapper;

import com.smartpantry.dto.AuthDtos.UserProfileResponse;
import com.smartpantry.dto.PantryItemDtos.PantryItemResponse;
import com.smartpantry.dto.RecipeDtos.RecipeIngredientDto;
import com.smartpantry.dto.RecipeDtos.RecipeResponse;
import com.smartpantry.entity.PantryItem;
import com.smartpantry.entity.Recipe;
import com.smartpantry.entity.User;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;

@Component
public class PantryMapper {

    public PantryItemResponse toResponse(PantryItem item) {
        long daysRemaining = ChronoUnit.DAYS.between(LocalDate.now(), item.getExpirationDate());
        String status = classifyStatus(daysRemaining);
        return new PantryItemResponse(
                item.getId(),
                item.getName(),
                item.getCategory(),
                item.getQuantity(),
                item.getUnit(),
                item.getPurchasePriceInr(),
                item.getPurchaseDate(),
                item.getExpirationDate(),
                item.getStorageLocation(),
                item.getNotes(),
                daysRemaining,
                status
        );
    }

    public String classifyStatus(long daysRemaining) {
        if (daysRemaining < 0) return "expired";
        if (daysRemaining <= 2) return "urgent";
        if (daysRemaining <= 7) return "expiring_soon";
        return "fresh";
    }

    public UserProfileResponse toProfile(User user) {
        return new UserProfileResponse(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getRole().name(),
                user.getPreferredCuisine(),
                user.getDietaryPreference(),
                user.getHouseholdSize(),
                user.getMonthlyBudgetInr(),
                user.getMonthlyWasteGoalKg(),
                user.isEmailNotifications(),
                user.getExpiryAlertDays()
        );
    }

    public RecipeResponse toRecipeResponse(Recipe recipe) {
        List<String> expiring = recipe.getExpiringIngredientsUsed().isBlank()
                ? List.of()
                : Arrays.stream(recipe.getExpiringIngredientsUsed().split("\\|\\|")).toList();
        List<String> steps = recipe.getInstructions().isBlank()
                ? List.of()
                : Arrays.stream(recipe.getInstructions().split("\\|\\|")).toList();
        List<RecipeIngredientDto> ingredients = recipe.getIngredients().stream()
                .map(i -> new RecipeIngredientDto(
                        i.getName(),
                        i.getQuantity(),
                        i.getUnit(),
                        i.isAvailable(),
                        i.getSubstitute(),
                        i.getPantryItem() != null ? i.getPantryItem().getId() : null
                )).toList();

        return new RecipeResponse(
                recipe.getId(),
                recipe.getTitle(),
                recipe.getCuisine(),
                recipe.getDescription(),
                recipe.getPrepTimeMinutes(),
                recipe.getServings(),
                recipe.getEstimatedCostInr(),
                recipe.getDietaryType(),
                expiring,
                recipe.getExpiringBenefitSummary(),
                steps,
                recipe.getSource(),
                ingredients
        );
    }

    public BigDecimal toKgEquivalent(BigDecimal quantity, String unit) {
        String normalized = unit == null ? "" : unit.trim().toLowerCase();
        return switch (normalized) {
            case "kg", "kilogram", "kilograms", "litre", "litres", "l" -> quantity.setScale(3, RoundingMode.HALF_UP);
            case "g", "gram", "grams", "ml" -> quantity.divide(BigDecimal.valueOf(1000), 3, RoundingMode.HALF_UP);
            case "pieces", "piece", "pcs" -> quantity.multiply(new BigDecimal("0.120")).setScale(3, RoundingMode.HALF_UP);
            case "bunches", "bunch" -> quantity.multiply(new BigDecimal("0.250")).setScale(3, RoundingMode.HALF_UP);
            default -> quantity.multiply(new BigDecimal("0.350")).setScale(3, RoundingMode.HALF_UP);
        };
    }
}
