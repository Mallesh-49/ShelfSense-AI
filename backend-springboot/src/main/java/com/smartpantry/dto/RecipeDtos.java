package com.smartpantry.dto;

import java.math.BigDecimal;
import java.util.List;

public class RecipeDtos {

    public record GenerateRecipeRequest(
            List<String> selectedIngredientNames,
            String cuisine,
            String dietaryPreference,
            Integer maxPrepMinutes,
            BigDecimal maxBudgetInr,
            boolean onlyExpiring,
            String customPrompt
    ) {}

    public record RecipeIngredientDto(
            String name,
            String quantity,
            String unit,
            boolean isAvailable,
            String substitute,
            Long pantryItemId
    ) {}

    public record RecipeResponse(
            Long id,
            String title,
            String cuisine,
            String description,
            Integer prepTimeMinutes,
            Integer servings,
            BigDecimal estimatedCostInr,
            String dietaryType,
            List<String> expiringIngredientsUsed,
            String expiringBenefitSummary,
            List<String> instructions,
            String source,
            List<RecipeIngredientDto> ingredients
    ) {}

    public record GenerateRecipeResponse(
            String source,
            String notice,
            List<RecipeResponse> recipes
    ) {}
}
