package com.smartpantry.service;

import com.smartpantry.ai.GeminiRecipeClient;
import com.smartpantry.dto.RecipeDtos.*;
import com.smartpantry.entity.*;
import com.smartpantry.exception.ResourceNotFoundException;
import com.smartpantry.mapper.PantryMapper;
import com.smartpantry.repository.ConsumptionRecordRepository;
import com.smartpantry.repository.PantryItemRepository;
import com.smartpantry.repository.RecipeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Service
public class RecipeService {

    private final RecipeRepository recipeRepository;
    private final PantryItemRepository pantryRepository;
    private final ConsumptionRecordRepository consumptionRepository;
    private final GeminiRecipeClient aiClient;
    private final PantryMapper mapper;

    public RecipeService(
            RecipeRepository recipeRepository,
            PantryItemRepository pantryRepository,
            ConsumptionRecordRepository consumptionRepository,
            GeminiRecipeClient aiClient,
            PantryMapper mapper) {
        this.recipeRepository = recipeRepository;
        this.pantryRepository = pantryRepository;
        this.consumptionRepository = consumptionRepository;
        this.aiClient = aiClient;
        this.mapper = mapper;
    }

    public List<RecipeResponse> listSaved(User user) {
        return recipeRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(mapper::toRecipeResponse)
                .toList();
    }

    public RecipeResponse getById(User user, Long id) {
        Recipe recipe = recipeRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Recipe not found."));
        return mapper.toRecipeResponse(recipe);
    }

    @Transactional
    public GenerateRecipeResponse generateAndSave(User user, GenerateRecipeRequest req) {
        List<PantryItem> pantry = pantryRepository.findByUserIdOrderByExpirationDateAsc(user.getId());
        String cuisine = req.cuisine() != null && !req.cuisine().isBlank() ? req.cuisine() : user.getPreferredCuisine();
        String diet = req.dietaryPreference() != null && !req.dietaryPreference().isBlank()
                ? req.dietaryPreference() : user.getDietaryPreference();

        GeminiRecipeClient.AiResult result = aiClient.generateRecipes(
                pantry, cuisine, diet, req.selectedIngredientNames(),
                req.maxPrepMinutes(), req.maxBudgetInr(), req.customPrompt());

        List<RecipeResponse> savedResponses = new ArrayList<>();
        for (var candidate : result.recipes()) {
            Recipe entity = new Recipe();
            entity.setUser(user);
            entity.setTitle(candidate.title());
            entity.setCuisine(candidate.cuisine());
            entity.setDescription(candidate.description());
            entity.setPrepTimeMinutes(candidate.prepTimeMinutes());
            entity.setServings(candidate.servings());
            entity.setEstimatedCostInr(candidate.estimatedCostInr());
            entity.setDietaryType(candidate.dietaryType());
            entity.setExpiringIngredientsUsed(String.join("||", candidate.expiringIngredientsUsed()));
            entity.setExpiringBenefitSummary(candidate.expiringBenefitSummary());
            entity.setInstructions(String.join("||", candidate.instructions()));
            entity.setSource(candidate.source());
            entity.setSaved(true);

            for (RecipeIngredientDto ingDto : candidate.ingredients()) {
                RecipeIngredient ri = new RecipeIngredient();
                ri.setRecipe(entity);
                ri.setName(ingDto.name());
                ri.setQuantity(ingDto.quantity());
                ri.setUnit(ingDto.unit());
                ri.setAvailable(ingDto.isAvailable());
                ri.setSubstitute(ingDto.substitute());
                if (ingDto.pantryItemId() != null) {
                    pantryRepository.findByIdAndUserId(ingDto.pantryItemId(), user.getId())
                            .ifPresent(ri::setPantryItem);
                }
                entity.getIngredients().add(ri);
            }
            savedResponses.add(mapper.toRecipeResponse(recipeRepository.save(entity)));
        }

        return new GenerateRecipeResponse(result.source(), result.notice(), savedResponses);
    }

    // Never deducts automatically on suggestion — only when explicitly confirmed cooked
    @Transactional
    public int confirmCooked(User user, Long recipeId) {
        Recipe recipe = recipeRepository.findByIdAndUserId(recipeId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Recipe not found."));
        int logged = 0;
        for (RecipeIngredient ing : recipe.getIngredients()) {
            if (!ing.isAvailable() || ing.getPantryItem() == null) continue;
            PantryItem item = ing.getPantryItem();
            if (!item.getUser().getId().equals(user.getId())) continue;

            BigDecimal avail = item.getQuantity();
            BigDecimal deduct = avail.multiply(new BigDecimal("0.35")).max(new BigDecimal("0.25")).min(avail)
                    .setScale(2, RoundingMode.HALF_UP);
            BigDecimal valUsed = avail.compareTo(BigDecimal.ZERO) > 0
                    ? item.getPurchasePriceInr().multiply(deduct).divide(avail, 2, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO;

            ConsumptionRecord rec = new ConsumptionRecord();
            rec.setUser(user);
            rec.setPantryItem(item);
            rec.setItemName(item.getName());
            rec.setCategory(item.getCategory());
            rec.setRecordType(RecordType.CONSUMED);
            rec.setQuantity(deduct);
            rec.setUnit(item.getUnit());
            rec.setWeightKgEquivalent(mapper.toKgEquivalent(deduct, item.getUnit()));
            rec.setEstimatedValueInr(valUsed);
            rec.setRecordDate(LocalDate.now());
            rec.setNotes("Cooked: " + recipe.getTitle());
            consumptionRepository.save(rec);

            BigDecimal remaining = avail.subtract(deduct);
            if (remaining.compareTo(new BigDecimal("0.05")) <= 0) {
                pantryRepository.delete(item);
            } else {
                item.setQuantity(remaining);
                item.setPurchasePriceInr(item.getPurchasePriceInr().subtract(valUsed).max(BigDecimal.ZERO));
                pantryRepository.save(item);
            }
            logged++;
        }
        return logged;
    }
}
